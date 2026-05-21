import { createClient } from "@supabase/supabase-js";
import { supabase } from "../supabase/client";

export async function shareClipboardMessage(
  roomId: string,
  content: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const trimmed = content.trim();
  if (!trimmed) return { ok: false, message: "Empty content" };

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) {
    return { ok: false, message: "Authentication not ready. Please refresh." };
  }

  const url = import.meta.env.VITE_SUPABASE_URL as string;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  const clientWithAuth = createClient(url, key, {
    global: {
      headers: { Authorization: `Bearer ${session.access_token}` },
    },
  });

  const { error } = await clientWithAuth.from("clipboard_messages").insert({
    room_id: roomId,
    user_id: session.user.id,
    content: trimmed,
  });

  if (error) {
    console.error("[ClipSync] Share to room error:", error);
    return { ok: false, message: error.message };
  }
  return { ok: true };
}
