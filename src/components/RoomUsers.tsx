import { useEffect, useState } from "react";
import { supabase } from "../supabase/client";
import toast from "react-hot-toast";

type RoomUser = {
  id: string;
  name: string;
};

type Props = {
  roomId: string;
};

export function RoomUsers({ roomId }: Props) {
  const [users, setUsers] = useState<RoomUser[]>([]);

  useEffect(() => {
    const load = async () => {
      const { data, error } = await supabase
        .from("users")
        .select("id, name")
        .eq("room_id", roomId)
        .order("name", { ascending: true });

      if (error) {
        toast.error(error.message);
        return;
      }

      setUsers(data ?? []);
    };

    load();

    const channel = supabase
      .channel(`room-${roomId}-users`)
      .on<RoomUser>(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "users",
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          setUsers((prev) => {
            if (payload.eventType === "INSERT") {
              const next = prev.filter((u) => u.id !== payload.new.id);
              return [...next, payload.new as RoomUser].sort((a, b) =>
                a.name.localeCompare(b.name),
              );
            }
            if (payload.eventType === "DELETE") {
              return prev.filter((u) => u.id !== payload.old.id);
            }
            if (payload.eventType === "UPDATE") {
              return prev
                .map((u) => (u.id === payload.new.id ? (payload.new as RoomUser) : u))
                .sort((a, b) => a.name.localeCompare(b.name));
            }
            return prev;
          });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 shadow-lg shadow-slate-950/50">
      <header className="mb-3 flex items-center justify-between gap-2 text-xs">
        <div>
          <h2 className="text-sm font-semibold text-slate-50">Active users</h2>
          <p className="text-xs text-slate-400">
            Up to 3 members can collaborate in this room.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-3 py-1 text-[0.7rem] text-slate-200">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          {users.length}/3 active
        </span>
      </header>

      <ul className="space-y-2 text-xs">
        {users.length === 0 && (
          <li className="text-slate-500">No active users yet.</li>
        )}
        {users.map((u) => (
          <li
            key={u.id}
            className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-[0.7rem] font-semibold text-slate-100">
                {u.name[0]?.toUpperCase() ?? "U"}
              </span>
              <span className="text-[0.78rem] text-slate-100">{u.name}</span>
            </div>
            <span className="text-[0.65rem] text-emerald-400">online</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

