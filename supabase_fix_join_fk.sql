-- Fix: users_room_id_fkey / 409 when joining a room
-- Cause: join_room deleted your membership first; if you were the last member,
--         delete_room_if_empty removed the room before INSERT.
-- Run in Supabase → SQL Editor → Run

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

grant execute on function public.join_room(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
