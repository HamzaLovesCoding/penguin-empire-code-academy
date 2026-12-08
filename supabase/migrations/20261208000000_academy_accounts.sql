create schema academy_private;
revoke all on schema academy_private from public, anon, authenticated, service_role;

create table academy_private.login_attempts (
  login_key text primary key,
  failures integer not null default 0 check (failures between 0 and 10),
  last_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  lease uuid,
  lease_until timestamptz
);

create table academy_private.sessions (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '30 days')
);
create index on academy_private.sessions (user_id, expires_at);

create table academy_private.progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null check (
    item_id ~ '^(j|frc)-[a-z0-9-]{1,80}$'
    or item_id ~ '^check:[a-z0-9_.-]{1,60}:[0-9]{1,2}$'
  ),
  completed_ms bigint check (completed_ms between 0 and 253402300799999),
  version bigint not null default 1,
  primary key (user_id, item_id)
);

create table academy_private.legacy_claims (
  browser_id uuid primary key,
  user_id uuid references auth.users(id) on delete set null
);
create index on academy_private.legacy_claims (user_id);

alter table academy_private.login_attempts enable row level security;
alter table academy_private.sessions enable row level security;
alter table academy_private.progress enable row level security;
alter table academy_private.legacy_claims enable row level security;

create function public.academy_begin_login(p_key text, p_lease uuid, p_signup boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  attempt academy_private.login_attempts%rowtype;
  current_time_at timestamptz;
begin
  if not p_signup and not exists (
    select 1 from auth.users where email = p_key || '@academy.invalid' and not is_sso_user
  ) then
    return jsonb_build_object('state', 'invalid');
  end if;
  insert into academy_private.login_attempts (login_key) values (p_key) on conflict do nothing;
  select * into attempt from academy_private.login_attempts where login_key = p_key for update;
  current_time_at := clock_timestamp();

  if attempt.locked_until > current_time_at then
    return jsonb_build_object('state', 'locked', 'retry_after',
      greatest(1, ceil(extract(epoch from attempt.locked_until - current_time_at))));
  end if;
  if attempt.lease_until > current_time_at then
    return jsonb_build_object('state', 'busy', 'retry_after', 1);
  end if;

  -- Count before calling Auth so a crashed function cannot make an attempt free.
  if attempt.locked_until is not null or attempt.last_attempt_at < current_time_at - interval '24 hours' then
    attempt.failures := 0;
  end if;
  update academy_private.login_attempts
    set failures = attempt.failures + 1,
        last_attempt_at = current_time_at,
        locked_until = case when attempt.failures = 9 then current_time_at + interval '15 minutes' end,
        lease = p_lease,
        lease_until = current_time_at + interval '45 seconds'
    where login_key = p_key;
  return jsonb_build_object('state', 'admitted');
end
$$;

create function public.academy_finish_login(
  p_key text, p_lease uuid, p_result text, p_user_id uuid, p_token_hash text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  attempt academy_private.login_attempts%rowtype;
  current_time_at timestamptz;
begin
  select * into attempt from academy_private.login_attempts where login_key = p_key for update;
  current_time_at := clock_timestamp();
  if not found or attempt.lease is distinct from p_lease or attempt.lease_until <= current_time_at then
    return jsonb_build_object('state', 'expired');
  end if;

  if p_result = 'success' then
    delete from academy_private.sessions where user_id = p_user_id and expires_at <= current_time_at;
    insert into academy_private.sessions (token_hash, user_id) values (p_token_hash, p_user_id);
    update academy_private.login_attempts
      set failures = 0, locked_until = null, lease = null, lease_until = null
      where login_key = p_key;
    return jsonb_build_object('state', 'success');
  end if;

  if p_result = 'ignored' then
    update academy_private.login_attempts
      set failures = failures - 1, locked_until = null, lease = null, lease_until = null
      where login_key = p_key;
    return jsonb_build_object('state', 'ignored');
  end if;

  if p_result <> 'invalid' or p_result is null then
    raise exception 'Invalid login disposition';
  end if;

  update academy_private.login_attempts
    set lease = null, lease_until = null,
        locked_until = case when attempt.failures = 10 then current_time_at + interval '15 minutes' end
    where login_key = p_key;
  if attempt.failures = 10 then
    return jsonb_build_object('state', 'locked', 'retry_after', 900);
  end if;
  return jsonb_build_object('state', 'invalid');
end
$$;

create function public.academy_progress(p_token_hash text, p_action text, p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid;
  requested_item text;
  expected_version bigint;
  new_completed_ms bigint;
  browser uuid;
  claimant uuid;
  changed boolean := false;
  snapshot jsonb;
begin
  if p_action = 'signout' then
    delete from academy_private.sessions where token_hash = p_token_hash;
    return jsonb_build_object('state', 'ok');
  end if;

  -- Sign-out and in-flight writes serialize on this row. Ownership never
  -- comes from a user ID supplied by the client.
  select session.user_id into member_id
    from academy_private.sessions as session
    join auth.users as account on account.id = session.user_id
    where session.token_hash = p_token_hash and session.expires_at > clock_timestamp()
      and (account.banned_until is null or account.banned_until <= clock_timestamp())
    for share of session;
  if not found then
    return jsonb_build_object('state', 'unauthorized');
  end if;

  if p_action in ('save', 'import') then
    -- Serialize quota checks and writes made from different devices.
    perform pg_advisory_xact_lock(hashtextextended(member_id::text, 2551));
  end if;

  if p_action = 'save' then
    requested_item := p_payload->>'item';
    expected_version := (p_payload->>'version')::bigint;
    if (p_payload->>'done')::boolean then
      new_completed_ms := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
    end if;

    -- Each item has its own version. A stale same-item write cannot undo a
    -- newer change, and the row stays present when a student unchecks it.
    if expected_version = 0 then
      if not exists (select 1 from academy_private.progress where user_id = member_id and item_id = requested_item)
        and (select count(*) from academy_private.progress where user_id = member_id) >= 400 then
        return jsonb_build_object('state', 'progress_limit');
      end if;
      insert into academy_private.progress (user_id, item_id, completed_ms)
        values (member_id, requested_item, new_completed_ms) on conflict do nothing;
    else
      update academy_private.progress set completed_ms = new_completed_ms, version = version + 1
        where user_id = member_id and item_id = requested_item and version = expected_version;
    end if;
    changed := not found;
  elsif p_action = 'import' then
    browser := (p_payload->>'browser')::uuid;
    if not exists (select 1 from academy_private.legacy_claims where browser_id = browser)
      and (select count(*) from academy_private.legacy_claims where user_id = member_id) >= 32 then
      return jsonb_build_object('state', 'import_limit');
    end if;
    if (
      select count(*)
      from (
        select item_id from academy_private.progress where user_id = member_id
        union
        select jsonb_object_keys(p_payload->'items')
      ) as total
    ) > 400 then
      return jsonb_build_object('state', 'progress_limit');
    end if;
    insert into academy_private.legacy_claims (browser_id, user_id)
      values (browser, member_id) on conflict do nothing;
    select user_id into claimant from academy_private.legacy_claims
      where browser_id = browser for update;
    if claimant is distinct from member_id then
      return jsonb_build_object('state', 'claimed');
    end if;
    insert into academy_private.progress (user_id, item_id, completed_ms)
      select member_id, entry.key, entry.value::bigint
      from jsonb_each_text(p_payload->'items') as entry
      on conflict do nothing;
  elsif p_action <> 'read' then
    raise exception 'Invalid progress action';
  end if;

  select coalesce(jsonb_object_agg(item_id, jsonb_build_array(completed_ms, version)), '{}'::jsonb)
    into snapshot from academy_private.progress where user_id = member_id;
  return jsonb_build_object('state', case when changed then 'changed' else 'ok' end, 'items', snapshot);
end
$$;

revoke all on function public.academy_begin_login(text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.academy_finish_login(text, uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.academy_progress(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.academy_begin_login(text, uuid, boolean) to service_role;
grant execute on function public.academy_finish_login(text, uuid, text, uuid, text) to service_role;
grant execute on function public.academy_progress(text, text, jsonb) to service_role;
