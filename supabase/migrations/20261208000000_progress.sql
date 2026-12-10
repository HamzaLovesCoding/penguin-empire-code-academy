-- Course progress for signed-in students. Accounts themselves are plain
-- Supabase Auth users; see account.js for how usernames map onto them.
--
-- One row per lesson or checklist step a student has touched. An unticked
-- item keeps its row with completed_at null, so the untick reaches the
-- student's other devices instead of being re-added from them.
create table public.progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id text not null check (
    item_id ~ '^(j|frc)-[a-z0-9-]{1,80}$'
    or item_id ~ '^check:[a-z0-9_.-]{1,60}:[0-9]{1,2}$'
  ),
  completed_at timestamptz,
  primary key (user_id, item_id)
);

alter table public.progress enable row level security;

create policy "Students read and write only their own progress"
  on public.progress for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.progress from anon;
grant select, insert, update on public.progress to authenticated;
