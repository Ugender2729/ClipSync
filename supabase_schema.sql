-- ClipSync core schema

create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- Rooms table
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  max_members integer not null default 3
);
-- Room password (mandatory for new rooms): stored as SHA-256 hex hash
alter table public.rooms add column if not exists room_password_hash text not null default '';
-- Short room code for invite: 5 digits + 2 letters (e.g. 12345AB)
alter table public.rooms add column if not exists room_code text unique;
create unique index if not exists rooms_room_code_key on public.rooms (room_code) where room_code is not null;

-- Users table mirrors auth.users and tracks room membership
create table if not exists public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  name text not null,
  joined_at timestamptz not null default now()
);

-- Clipboard messages within a room
create table if not exists public.clipboard_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

-- Basic index to speed up queries
create index if not exists clipboard_messages_room_id_created_at_idx
  on public.clipboard_messages (room_id, created_at desc);

create index if not exists users_room_id_idx
  on public.users (room_id);

-- When the last user leaves a room, delete the room (and cascade deletes clipboard_messages) for performance
create or replace function public.delete_room_if_empty()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.users where room_id = old.room_id;
  if v_count = 0 then
    delete from public.rooms where id = old.room_id;
  end if;
  return old;
end;
$$;

drop trigger if exists trigger_delete_room_when_empty on public.users;
create trigger trigger_delete_room_when_empty
  after delete on public.users
  for each row
  execute function public.delete_room_if_empty();

-- Helper function to enforce max 3 members per room
create or replace function public.room_has_capacity(target_room_id uuid)
returns boolean
language plpgsql
security definer
as $$
declare
  current_members integer;
  max_members integer;
begin
  select count(*) into current_members
  from public.users
  where room_id = target_room_id;

  select r.max_members into max_members
  from public.rooms r
  where r.id = target_room_id;

  if max_members is null then
    max_members := 3;
  end if;

  return current_members < max_members;
end;
$$;

-- Returns current user's room_id (used in RLS to avoid recursion on users table)
create or replace function public.current_user_room_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select room_id from public.users where id = auth.uid() limit 1;
$$;

-- Resolve room code (5+2) or uuid to room uuid (for loading room page / join)
create or replace function public.get_room_uuid(p_room_id_or_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if length(trim(p_room_id_or_code)) = 36 and trim(p_room_id_or_code) ~ '^[0-9a-fA-F-]{36}$' then
    return trim(p_room_id_or_code)::uuid;
  end if;
  select id into v_id from public.rooms where lower(trim(room_code)) = lower(trim(p_room_id_or_code));
  return v_id;
end;
$$;

-- Verify room password when joining (client sends SHA-256 hex hash; no pgcrypto needed for join)
-- Parameter order (p_password_hash, p_room_id_or_code) matches PostgREST schema cache.
drop function if exists public.get_room_id_if_password(uuid, text);
drop function if exists public.get_room_id_if_password(text, text);
create or replace function public.get_room_id_if_password(p_password_hash text, p_room_id_or_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_stored_hash text;
begin
  v_room_id := public.get_room_uuid(p_room_id_or_code);
  if v_room_id is null then
    return null;
  end if;
  select room_password_hash into v_stored_hash from public.rooms where id = v_room_id;
  if v_stored_hash is null or trim(v_stored_hash) = '' then
    if p_password_hash is null or trim(p_password_hash) = '' then
      return v_room_id;
    end if;
    return null;
  end if;
  if trim(p_password_hash) = v_stored_hash then
    return v_room_id;
  end if;
  return null;
end;
$$;

grant execute on function public.get_room_uuid(text) to anon;
grant execute on function public.get_room_uuid(text) to authenticated;
grant execute on function public.get_room_id_if_password(text, text) to anon;
grant execute on function public.get_room_id_if_password(text, text) to authenticated;

-- Join room in one transaction (avoids FK/RLS races from separate delete + insert from client)
drop function if exists public.join_room(text, text, text);
create or replace function public.join_room(
  p_password_hash text,
  p_room_id_or_code text,
  p_display_name text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_room_id uuid;
  v_current_room uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  v_room_id := public.get_room_id_if_password(p_password_hash, p_room_id_or_code);
  if v_room_id is null then
    return null;
  end if;

  select room_id into v_current_room from public.users where id = v_uid;

  -- Already in this room: update display name only (do not DELETE — that would
  -- fire delete_room_if_empty and remove the room when you are the last member).
  if v_current_room = v_room_id then
    update public.users
    set name = coalesce(nullif(trim(p_display_name), ''), name)
    where id = v_uid;
    return v_room_id;
  end if;

  if not public.room_has_capacity(v_room_id) then
    raise exception 'Room is full';
  end if;

  delete from public.users where id = v_uid;

  if not exists (select 1 from public.rooms where id = v_room_id) then
    raise exception 'Room no longer exists';
  end if;

  insert into public.users (id, room_id, name)
  values (
    v_uid,
    v_room_id,
    coalesce(nullif(trim(p_display_name), ''), 'Guest')
  );
  return v_room_id;
end;
$$;

grant execute on function public.join_room(text, text, text) to anon;
grant execute on function public.join_room(text, text, text) to authenticated;

-- Generate unique room code: 5 digits + 2 letters (e.g. 12345AB)
create or replace function public.generate_room_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_exists boolean;
begin
  loop
    v_code := (floor(random() * 90000 + 10000))::text
      || chr(65 + floor(random() * 26)::int)
      || chr(65 + floor(random() * 26)::int);
    select exists(select 1 from public.rooms where room_code = v_code) into v_exists;
    exit when not v_exists;
  end loop;
  return v_code;
end;
$$;

-- Create room + add creator as first member; returns room_code (5 digits + 2 letters) for invite link
drop function if exists public.create_room(text, text);
create or replace function public.create_room(p_password_hash text, p_display_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_room_id uuid;
  v_room_code text;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if nullif(trim(p_password_hash), '') is null then
    raise exception 'Room password is required';
  end if;
  -- Leave current room (one user = one room; avoids users_pkey conflict when creating a new room)
  delete from public.users where id = v_uid;
  v_room_code := public.generate_room_code();
  insert into public.rooms (max_members, room_password_hash, room_code)
  values (3, trim(p_password_hash), v_room_code)
  returning id into v_room_id;
  insert into public.users (id, room_id, name)
  values (v_uid, v_room_id, nullif(trim(p_display_name), ''));
  return v_room_code;
end;
$$;

grant execute on function public.create_room(text, text) to anon;
grant execute on function public.create_room(text, text) to authenticated;

-- Ensure anon/authenticated can use tables (RLS still enforces row-level access)
grant all on public.rooms to anon, authenticated;
grant all on public.users to anon, authenticated;
grant all on public.clipboard_messages to anon, authenticated;

-- Enable Row Level Security
alter table public.rooms enable row level security;
alter table public.users enable row level security;
alter table public.clipboard_messages enable row level security;

-- RLS policies (drop first so script can be re-run safely)
drop policy if exists "Rooms are readable by members only" on public.rooms;
drop policy if exists "Rooms can be created by authenticated users" on public.rooms;
drop policy if exists "Users visible to members of same room" on public.users;
drop policy if exists "Users can join room if capacity" on public.users;
drop policy if exists "Users can remove themselves" on public.users;
drop policy if exists "Messages readable within room" on public.clipboard_messages;
drop policy if exists "Members can send messages in their room" on public.clipboard_messages;
drop policy if exists "Members can delete messages in their room" on public.clipboard_messages;

-- Rooms: users can read rooms they are a member of
create policy "Rooms are readable by members only"
  on public.rooms
  for select
  using (
    exists (
      select 1
      from public.users u
      where u.room_id = rooms.id
        and u.id = auth.uid()
    )
  );

-- Rooms: anyone authenticated can create a room
create policy "Rooms can be created by authenticated users"
  on public.rooms
  for insert
  with check (auth.uid() is not null);

-- Users: membership rows are readable within your room (no self-reference to avoid recursion)
create policy "Users visible to members of same room"
  on public.users
  for select
  using (room_id = public.current_user_room_id());

-- Users: a user can create their own membership while room has capacity
create policy "Users can join room if capacity"
  on public.users
  for insert
  with check (
    id = auth.uid()
    and public.room_has_capacity(room_id)
  );

-- Users: a user can remove themselves from a room
create policy "Users can remove themselves"
  on public.users
  for delete
  using (id = auth.uid());

-- Clipboard: messages are readable to members of the corresponding room
create policy "Messages readable within room"
  on public.clipboard_messages
  for select
  using (
    exists (
      select 1
      from public.users u
      where u.room_id = clipboard_messages.room_id
        and u.id = auth.uid()
    )
  );

-- Clipboard: members can send messages to their room only
create policy "Members can send messages in their room"
  on public.clipboard_messages
  for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.users u
      where u.id = auth.uid()
        and u.room_id = clipboard_messages.room_id
    )
  );

-- Clipboard: members can delete any snippet in their room
create policy "Members can delete messages in their room"
  on public.clipboard_messages
  for delete
  using (
    exists (
      select 1
      from public.users u
      where u.room_id = clipboard_messages.room_id
        and u.id = auth.uid()
    )
  );

-- Realtime: enable logical replication (may error if tables already in publication; safe to ignore)
do $$
begin
  alter publication supabase_realtime add table public.rooms;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.users;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.clipboard_messages;
exception when duplicate_object then null;
end $$;

