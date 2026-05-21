import { createClient } from "@supabase/supabase-js";
import { supabase } from "../supabase/client";

async function getAuthedClient() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return null;

  const url = import.meta.env.VITE_SUPABASE_URL as string;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  return createClient(url, key, {
    global: {
      headers: { Authorization: `Bearer ${session.access_token}` },
    },
  });
}

export async function deleteClipboardMessage(
  messageId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const client = await getAuthedClient();
  if (!client) {
    return { ok: false, message: "Authentication not ready. Please refresh." };
  }

  const { error } = await client
    .from("clipboard_messages")
    .delete()
    .eq("id", messageId);

  if (error) {
    console.error("[ClipSync] Delete message error:", error);
    return { ok: false, message: error.message };
  }
  return { ok: true };
}

export async function deleteAllClipboardMessages(
  roomId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const client = await getAuthedClient();
  if (!client) {
    return { ok: false, message: "Authentication not ready. Please refresh." };
  }

  const { error } = await client
    .from("clipboard_messages")
    .delete()
    .eq("room_id", roomId);

  if (error) {
    console.error("[ClipSync] Clear room messages error:", error);
    return { ok: false, message: error.message };
  }
  return { ok: true };
}
