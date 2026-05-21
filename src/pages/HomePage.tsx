import { useSearchParams } from "react-router-dom";
import { RoomForm } from "../components/RoomForm";

export function HomePage() {
  const [searchParams] = useSearchParams();
  const joinCode = searchParams.get("join") ?? undefined;

  return (
    <div className="flex flex-col gap-6 md:flex-row md:items-stretch">
      <section className="md:w-1/2">
        <h1 className="mb-3 text-3xl font-semibold tracking-tight text-slate-50 md:text-4xl">
          Secure realtime clipboard sharing for small teams.
        </h1>
        <p className="mb-4 text-sm text-slate-300 md:text-base">
          ClipSync keeps up to three teammates in perfect clipboard sync. Paste
          code, logs, or notes and they appear instantly for everyone in the
          room.
        </p>
        <ul className="mb-4 space-y-1.5 text-xs text-slate-300">
          <li>• User 1 creates a room; User 2 joins with code + password.</li>
          <li>• In the room, both click Enable clipboard sync once.</li>
          <li>• Copy or paste on either side — the other clipboard updates.</li>
        </ul>
        <p className="text-xs text-slate-500">
          You are signed in anonymously by default. Swap to OAuth/email auth in
          Supabase if your team requires stricter identity guarantees.
        </p>
      </section>
      <section className="md:w-1/2">
        <RoomForm initialJoinCode={joinCode} />
      </section>
    </div>
  );
}

