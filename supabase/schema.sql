-- Impromptu Studio: accounts and progress sync.
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.
-- It is safe to run again (it only creates what is missing).

-- One row per user holding their synced progress (practice history, own questions, library edits, settings).
create table if not exists public.user_data (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_data_size check (pg_column_size(data) < 5000000)  -- about 5 MB, far more than the app stores
);

-- Row-level security: each signed-in user can see and change ONLY their own row. Nobody else can (not even signed-in users).
alter table public.user_data enable row level security;

drop policy if exists "Users read their own data" on public.user_data;
create policy "Users read their own data" on public.user_data
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users add their own data" on public.user_data;
create policy "Users add their own data" on public.user_data
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users update their own data" on public.user_data;
create policy "Users update their own data" on public.user_data
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete their own data" on public.user_data;
create policy "Users delete their own data" on public.user_data
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Visitors who are not signed in get no access at all.
revoke all on public.user_data from anon;
grant select, insert, update, delete on public.user_data to authenticated;

-- "Delete my account" in the app: removes the signed-in user (their user_data row goes with it).
-- Runs with elevated rights, but can only ever delete the caller's own account.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
