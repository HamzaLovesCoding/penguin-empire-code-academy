-- Moderators: accounts allowed to see every student's progress on the
-- moderator page (site/moderator/). Students still see only their own rows.
--
-- To make an account a moderator, sign up on the site first, then run this
-- in the Supabase SQL editor with that account's username:
--
--   insert into public.moderators (user_id)
--   select id from auth.users where email = 'USERNAME@students.pe2551.invalid';

create table public.moderators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

-- No policies on purpose: nobody edits this list through the API. Only the
-- SQL editor (as the project owner) can add or remove a moderator.
alter table public.moderators enable row level security;
revoke all on public.moderators from anon, authenticated;

-- security definer so it can read the locked-down table above. It only ever
-- answers for the caller.
create function public.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.moderators m where m.user_id = (select auth.uid()));
$$;

revoke execute on function public.is_moderator() from public, anon;
grant execute on function public.is_moderator() to authenticated;

-- Every account with its username and sign-in dates. auth.users isn't exposed
-- to the API, so this is the only way to list accounts, and it returns no rows
-- unless the caller is a moderator.
create function public.moderator_roster()
returns table (
  user_id uuid,
  username text,
  joined_at timestamptz,
  last_sign_in_at timestamptz,
  is_moderator boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    u.id,
    coalesce(u.raw_user_meta_data ->> 'username', split_part(u.email, '@', 1)),
    u.created_at,
    u.last_sign_in_at,
    exists (select 1 from public.moderators m where m.user_id = u.id)
  from auth.users u
  where public.is_moderator()
  order by u.created_at;
$$;

revoke execute on function public.moderator_roster() from public, anon;
grant execute on function public.moderator_roster() to authenticated;

-- Read-only. Policies add up, so students keep their own read and write policy
-- and moderators also get to read everyone's rows. Moderators can't change
-- anyone else's progress.
create policy "Moderators read every student's progress"
  on public.progress for select to authenticated
  using ((select public.is_moderator()));
