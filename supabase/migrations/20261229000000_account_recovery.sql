-- Username-only accounts have no inbox. Keep a single recovery code per
-- student outside the API schema and outside the moderator progress feed.
create schema if not exists academy_private;
revoke all on schema academy_private from public, anon, authenticated;
create table academy_private.recovery_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  digest text not null unique,
  expires_at timestamptz not null
);
alter table academy_private.recovery_codes enable row level security;
revoke all on academy_private.recovery_codes from public, anon, authenticated;

-- The browser asks for the current password again. Check the signed method
-- timestamp too, so a refreshed session on a shared laptop isn't sufficient.
create function public.issue_recovery_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  code text;
begin
  if owner_id is null or not exists (
    select 1 from jsonb_array_elements(auth.jwt() -> 'amr') as method
    where method ->> 'method' = 'password'
      and to_timestamp((method ->> 'timestamp')::double precision) >= now() - interval '90 seconds'
  ) or not exists (
    select 1 from auth.sessions s
    where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = owner_id
  ) then
    raise exception 'Please confirm your password again' using errcode = '42501';
  end if;

  code := replace(gen_random_uuid()::text, '-', '');
  insert into academy_private.recovery_codes (user_id, digest, expires_at)
    values (owner_id, encode(sha256(convert_to(code, 'UTF8')), 'hex'), now() + interval '1 year')
    on conflict (user_id) do update set digest = excluded.digest, expires_at = excluded.expires_at;
  return code;
end;
$$;
revoke all on function public.issue_recovery_code() from public, anon;
grant execute on function public.issue_recovery_code() to authenticated;

-- Claim before changing the password. Two concurrent requests with the
-- same code cannot both succeed, even on different Edge Function instances.
create function public.claim_recovery_code(student_name text, code_digest text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  delete from academy_private.recovery_codes c using auth.users u
  where c.user_id = u.id and c.digest = code_digest and c.expires_at > now()
    and u.email = student_name || '@students.pe2551.invalid'
  returning c.user_id;
$$;
revoke all on function public.claim_recovery_code(text, text) from public, anon, authenticated;
grant execute on function public.claim_recovery_code(text, text) to service_role;

-- A lead resetting a password in Auth must invalidate any earlier paper code.
create function academy_private.clear_recovery_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from academy_private.recovery_codes where user_id = new.id;
  return new;
end;
$$;
revoke all on function academy_private.clear_recovery_code() from public, anon, authenticated;
create trigger academy_password_changed
  after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function academy_private.clear_recovery_code();
