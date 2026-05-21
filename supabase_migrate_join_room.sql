-- Run this in Supabase Dashboard → SQL Editor → Run
-- Fixes: POST /rest/v1/rpc/join_room → 404 / "Could not find function join_room"

-- Dependencies (safe to re-run)
create or replace function public.room_has_capacity(target_room_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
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

create or replace function public.get_room_uuid(p_room_id_or_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if length(trim(p_room_id_or_code)) = 36
     and trim(p_room_id_or_code) ~ '^[0-9a-fA-F-]{36}$' then
    return trim(p_room_id_or_code)::uuid;
  end if;
  select id into v_id
  from public.rooms
  where lower(trim(room_code)) = lower(trim(p_room_id_or_code));
  return v_id;
end;
$$;

drop function if exists public.get_room_id_if_password(uuid, text);
drop function if exists public.get_room_id_if_password(text, text);
create or replace function public.get_room_id_if_password(
  p_password_hash text,
  p_room_id_or_code text
)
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

-- Main fix: join_room RPC (parameter names must match the app)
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

  -- Already in this room: update name only (never DELETE first — empty-room trigger
  -- would delete the room when you are the last member → users_room_id_fkey 409).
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

grant execute on function public.get_room_uuid(text) to anon, authenticated;
grant execute on function public.get_room_id_if_password(text, text) to anon, authenticated;
grant execute on function public.join_room(text, text, text) to anon, authenticated;

-- Tell PostgREST to reload the schema (removes 404 right away)
notify pgrst, 'reload schema';
