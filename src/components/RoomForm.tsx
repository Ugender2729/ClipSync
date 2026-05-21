import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { createClient } from "@supabase/supabase-js";
import { supabase } from "../supabase/client";
import toast from "react-hot-toast";
import { useSupabaseSession } from "../supabase/SupabaseProvider";
import { hashPassword } from "../utils/hashPassword";

type Mode = "create" | "join";

type Props = { initialJoinCode?: string };

export function RoomForm({ initialJoinCode }: Props) {
  const { session, loading: authLoading } = useSupabaseSession();
  const [mode, setMode] = useState<Mode>(initialJoinCode ? "join" : "create");
  const [roomId, setRoomId] = useState(initialJoinCode ?? "");
  const [roomPassword, setRoomPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (initialJoinCode) {
      setMode("join");
      setRoomId(initialJoinCode);
    }
  }, [initialJoinCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Please enter a display name.");
      return;
    }
    if (!roomPassword.trim()) {
      toast.error("Room password is required.");
      return;
    }
    setLoading(true);

    try {
      const {
        data: { session: currentSession },
        error: sessionError,
      } = await supabase.auth.getSession();
      if (sessionError || !currentSession) {
        toast.error(
          "You're not signed in. Enable Anonymous sign-in in Supabase (Authentication → Providers → Anonymous), then refresh.",
        );
        return;
      }
      // Use a client that explicitly sends the session token (fixes 403 when JWT wasn't sent to PostgREST)
      const url = import.meta.env.VITE_SUPABASE_URL as string;
      const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
      const clientWithAuth = createClient(url, key, {
        global: {
          headers: {
            Authorization: `Bearer ${currentSession.access_token}`,
          },
        },
      });

      if (mode === "create") {
        const roomPasswordHash = await hashPassword(roomPassword.trim());
        const { data: roomCode, error: roomError } = await clientWithAuth.rpc(
          "create_room",
          {
            p_password_hash: roomPasswordHash,
            p_display_name: name.trim(),
          },
        );

        if (roomError) {
          console.error("[ClipSync] Create room error:", roomError);
          toast.error(roomError.message || "Failed to create room.");
          return;
        }
        if (!roomCode) {
          toast.error("Failed to create room.");
          return;
        }

        navigate(`/room/${roomCode}`);
      } else {
        const raw = roomId.trim();
        if (!raw) {
          toast.error("Enter a room ID or invite link.");
          return;
        }
        let codeOrId = raw.includes("/room/")
          ? raw.split("/room/")[1]?.split("?")[0]?.split("#")[0]?.trim() ?? raw
          : raw;
        codeOrId = codeOrId.replace(/\/$/, "").trim();
        if (!codeOrId) {
          toast.error("Enter a valid room code or invite link.");
          return;
        }

        const joinPasswordHash = await hashPassword(roomPassword.trim());
        const { data: joinedRoomId, error: joinError } = await clientWithAuth.rpc(
          "join_room",
          {
            p_password_hash: joinPasswordHash,
            p_room_id_or_code: codeOrId,
            p_display_name: name.trim(),
          },
        );

        if (joinError) {
          console.error("[ClipSync] join_room error:", joinError);
          const missingRpc =
            joinError.code === "PGRST202" ||
            joinError.message?.includes("join_room") ||
            (joinError as { status?: number }).status === 404;
          const fkConflict =
            joinError.code === "23503" ||
            joinError.message?.includes("users_room_id_fkey") ||
            (joinError as { status?: number }).status === 409;
          toast.error(
            missingRpc
              ? "Join is not set up in Supabase yet. Open SQL Editor, run supabase_migrate_join_room.sql from this project, then try again."
              : fkConflict
                ? "Join failed (room was removed mid-join). Run supabase_fix_join_fk.sql in Supabase SQL Editor, refresh, and try again. If the room is gone, ask the creator for a new invite."
                : joinError.message ||
                    "Could not join room. Check the console for details.",
          );
          return;
        }
        if (!joinedRoomId) {
          toast.error(
            "Room not found or wrong password. Check the code and invite link, or the exact password the creator set.",
          );
          return;
        }

        toast.success(`Joined room as ${name.trim()}.`);
        navigate(`/room/${codeOrId}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl shadow-slate-950/60 backdrop-blur">
      <div className="mb-4 flex gap-2 rounded-xl bg-slate-900/80 p-1 text-sm text-slate-300">
        <button
          type="button"
          onClick={() => setMode("create")}
          className={`flex-1 rounded-lg px-3 py-2 transition ${
            mode === "create"
              ? "bg-brand-600 text-slate-50 shadow-lg shadow-brand-600/40"
              : "hover:bg-slate-800/80"
          }`}
        >
          Create room
        </button>
        <button
          type="button"
          onClick={() => setMode("join")}
          className={`flex-1 rounded-lg px-3 py-2 transition ${
            mode === "join"
              ? "bg-brand-600 text-slate-50 shadow-lg shadow-brand-600/40"
              : "hover:bg-slate-800/80"
          }`}
        >
          Join room
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
            Display name
          </label>
          <input
            className="w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm text-slate-50 outline-none ring-brand-500/60 transition placeholder:text-slate-500 focus:border-brand-500 focus:ring-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Alice or Bob"
            maxLength={50}
          />
          <p className="text-[0.7rem] text-slate-500">
            Two people can use the same display name. For a second teammate, use
            another browser or incognito (not the same tab).
          </p>
        </div>

        {mode === "join" && (
          <div className="space-y-1.5">
            <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
              Room ID
            </label>
            <input
              className="w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm text-slate-50 outline-none ring-brand-500/60 transition placeholder:text-slate-500 focus:border-brand-500 focus:ring-2"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              placeholder="e.g. 12345AB or paste invite link"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
            Room password (required)
          </label>
          <input
            type="password"
            className="w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm text-slate-50 outline-none ring-brand-500/60 transition placeholder:text-slate-500 focus:border-brand-500 focus:ring-2"
            value={roomPassword}
            onChange={(e) => setRoomPassword(e.target.value)}
            placeholder={
              mode === "create"
                ? "Set a password for the room"
                : "Enter the room password"
            }
            minLength={1}
          />
        </div>

        {!authLoading && !session && (
          <p className="rounded-lg border border-amber-800/50 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
            You need to be signed in to create or join a room. Enable Anonymous
            sign-in in Supabase (Authentication → Providers → Anonymous), then
            refresh this page.
          </p>
        )}
        <button
          type="submit"
          disabled={loading || (!session && !authLoading)}
          className="mt-2 inline-flex w-full items-center justify-center rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-slate-50 shadow-lg shadow-brand-600/40 transition hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading
            ? mode === "create"
              ? "Creating room..."
              : "Joining room..."
            : mode === "create"
              ? "Create secure room"
              : "Join room"}
        </button>
      </form>
    </div>
  );
}

