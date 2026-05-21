-- Run this once in Supabase SQL Editor to fix "infinite recursion in policy for relation users"
-- Then refresh your app and try creating a room again.

-- 1. Helper: current user's room_id (avoids reading users table inside users RLS)
create or replace function public.current_user_room_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select room_id from public.users where id = auth.uid() limit 1;
$$;

-- 2. Remove the recursive policy
drop policy if exists "Users visible to members of same room" on public.users;

-- 3. Add non-recursive policy
create policy "Users visible to members of same room"
  on public.users
  for select
  using (room_id = public.current_user_room_id());
