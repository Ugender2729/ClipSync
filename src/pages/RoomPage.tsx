import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { supabase } from "../supabase/client";
import { ClipboardBoard } from "../components/ClipboardBoard";
import { RoomUsers } from "../components/RoomUsers";
import { useSupabaseSession } from "../supabase/SupabaseProvider";

type RoomInfo = { roomId: string; roomCode: string };

export function RoomPage() {
  const { roomId: roomIdOrCode } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { session } = useSupabaseSession();
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!roomIdOrCode) return;
    const loadRoom = async () => {
      const { data: resolvedUuid, error: rpcError } = await supabase.rpc(
        "get_room_uuid",
        { p_room_id_or_code: roomIdOrCode },
      );
      if (rpcError || !resolvedUuid) {
        toast.error("Room not found. Check the link or use the room code.");
        navigate("/", { replace: true });
        return;
      }
      const { data: roomRow, error } = await supabase
        .from("rooms")
        .select("id, room_code")
        .eq("id", resolvedUuid)
        .single();

      if (error || !roomRow) {
        toast.success("Enter the room password and your name below to join.");
        navigate(`/?join=${encodeURIComponent(roomIdOrCode)}`, {
          replace: true,
        });
        return;
      }
      setRoom({
        roomId: roomRow.id,
        roomCode: roomRow.room_code ?? roomRow.id,
      });
      setLoading(false);
    };
    loadRoom();
  }, [roomIdOrCode, navigate]);

  const copyInvite = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/room/${room.roomCode}`,
      );
      toast.success("Invite link copied.");
    } catch {
      toast.error("Unable to access clipboard.");
    }
  };

  const copyRoomCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.roomCode);
      toast.success("Room code copied. Share it and the room password.");
    } catch {
      toast.error("Unable to access clipboard.");
    }
  };

  const leaveRoom = async () => {
    if (!session?.user?.id || leaving) return;
    setLeaving(true);
    const { error } = await supabase
      .from("users")
      .delete()
      .eq("id", session.user.id);
    setLeaving(false);
    if (error) toast.error(error.message);
    navigate("/", { replace: true });
  };

  if (!roomIdOrCode || loading || !room) {
    return (
      <p className="text-sm text-slate-400">
        Loading room and validating access...
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-3">
        <div>
          <h1 className="text-sm font-semibold text-slate-50">
            Room{" "}
            <span className="font-mono text-lg text-brand-400">
              {room.roomCode}
            </span>
            <button
              type="button"
              onClick={copyRoomCode}
              className="ml-2 rounded border border-slate-600 px-2 py-0.5 text-xs font-medium text-slate-300 hover:border-brand-500 hover:text-brand-400"
              title="Copy room code"
            >
              Copy code
            </button>
          </h1>
          <p className="text-xs text-slate-400">
            Share the link or room code + password with teammates. No public
            listing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={copyInvite}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-1.5 font-medium text-slate-100 transition hover:border-brand-500 hover:bg-brand-600/20"
          >
            Copy invite link
          </button>
          <button
            type="button"
            onClick={leaveRoom}
            disabled={leaving}
            className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 font-medium text-slate-300 transition hover:border-slate-600 disabled:opacity-60"
          >
            {leaving ? "Leaving…" : "Leave room"}
          </button>
        </div>
      </header>

      <ClipboardBoard
        roomId={room.roomId}
        currentUserId={session?.user?.id}
      />

      <RoomUsers roomId={room.roomId} />
    </div>
  );
}

