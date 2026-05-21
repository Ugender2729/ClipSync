-- Allow room members to delete clipboard snippets. Run in Supabase SQL Editor.

drop policy if exists "Members can delete messages in their room" on public.clipboard_messages;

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

notify pgrst, 'reload schema';
