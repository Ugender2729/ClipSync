import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../supabase/client";
import toast from "react-hot-toast";
import { format } from "date-fns";
import { ClipboardPermissionBanner } from "./ClipboardPermissionBanner";
import { useInvisibleClipboard } from "../hooks/useInvisibleClipboard";
import {
  getClipboardSyncEnabled,
  readClipboard,
  setClipboardSyncEnabled,
  writeClipboard,
} from "../utils/clipboard";
import {
  deleteAllClipboardMessages,
  deleteClipboardMessage,
} from "../utils/deleteClipboardMessage";
import { shareClipboardMessage } from "../utils/shareClipboardMessage";

type ClipboardMessage = {
  id: string;
  room_id: string;
  user_id: string;
  content: string;
  created_at: string;
  users?: {
    name: string | null;
  } | null;
};

type Props = {
  roomId: string;
  currentUserId?: string;
};

const CLIPBOARD_POLL_MS = 1200;
const RECEIVE_POLL_MS = 800;

export function ClipboardBoard({ roomId, currentUserId }: Props) {
  const [messages, setMessages] = useState<ClipboardMessage[]>([]);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingAll, setClearingAll] = useState(false);
  const [syncEnabled, setSyncEnabled] = useState(() => getClipboardSyncEnabled());
  const syncRef = useRef(syncEnabled);
  const currentUserIdRef = useRef(currentUserId);
  const lastCopiedIdRef = useRef<string | null>(null);
  const lastSharedTextRef = useRef<string>("");
  const lastReceivedTextRef = useRef<string>("");
  const sendingRef = useRef(false);
  const messagesRef = useRef<ClipboardMessage[]>([]);

  const { copyInvisible } = useInvisibleClipboard(syncEnabled);

  useEffect(() => {
    syncRef.current = syncEnabled;
  }, [syncEnabled]);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const applyInvisibleCopy = useCallback(
    async (text: string, messageId: string) => {
      if (!syncRef.current) return false;
      const uid = currentUserIdRef.current;
      if (uid && messagesRef.current.some((m) => m.id === messageId && m.user_id === uid)) {
        return false;
      }
      if (messageId === lastCopiedIdRef.current) return true;

      const ok = await copyInvisible(text, messageId);
      if (ok) {
        lastCopiedIdRef.current = messageId;
        lastReceivedTextRef.current = text;
      }
      return ok;
    },
    [copyInvisible],
  );

  const copyLatestFromOthers = useCallback(
    async (list: ClipboardMessage[]) => {
      const uid = currentUserIdRef.current;
      if (!syncRef.current || !uid) return;
      const latest = list.find((m) => m.user_id !== uid);
      if (!latest) return;
      await applyInvisibleCopy(latest.content, latest.id);
    },
    [applyInvisibleCopy],
  );

  const shareToRoom = useCallback(
    async (raw: string, quiet = false): Promise<boolean> => {
      const trimmed = raw.trim();
      if (!trimmed || sendingRef.current) return false;
      if (trimmed === lastSharedTextRef.current) return false;

      sendingRef.current = true;
      setSending(true);
      try {
        const result = await shareClipboardMessage(roomId, trimmed);
        if (!result.ok) {
          if (!quiet) toast.error(result.message);
          return false;
        }
        lastSharedTextRef.current = trimmed;
        setContent("");
        if (!quiet) toast.success("Shared with room.");
        return true;
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [roomId],
  );

  useEffect(() => {
    const loadInitial = async () => {
      const { data: messagesData, error } = await supabase
        .from("clipboard_messages")
        .select("id, room_id, user_id, content, created_at")
        .eq("room_id", roomId)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) {
        toast.error(error.message);
        return;
      }
      const list = messagesData ?? [];
      if (list.length === 0) {
        setMessages([]);
        return;
      }
      const userIds = [...new Set(list.map((m) => m.user_id))];
      const { data: userRows } = await supabase
        .from("users")
        .select("id, name")
        .in("id", userIds);
      const nameByUserId = new Map(
        (userRows ?? []).map((u) => [u.id, u.name]),
      );
      const enriched = list.map((m) => ({
        ...m,
        users: { name: nameByUserId.get(m.user_id) ?? null },
      }));
      setMessages(enriched);
      if (syncEnabled) {
        await copyLatestFromOthers(enriched);
      }
    };

    loadInitial();

    const channel = supabase
      .channel(`room-${roomId}-clipboard`)
      .on<ClipboardMessage>(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "clipboard_messages",
          filter: `room_id=eq.${roomId}`,
        },
        async (payload) => {
          const message = payload.new as ClipboardMessage;
          const uid = currentUserIdRef.current;

          const { data: userRow } = await supabase
            .from("users")
            .select("name")
            .eq("id", message.user_id)
            .single();

          const enriched: ClipboardMessage = {
            ...message,
            users: userRow ? { name: userRow.name } : null,
          };

          setMessages((prev) => [enriched, ...prev]);

          if (syncRef.current && message.user_id !== uid) {
            await applyInvisibleCopy(message.content, message.id);
          }
        },
      )
      .on<{ id: string }>(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "clipboard_messages",
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const removedId = payload.old.id;
          setMessages((prev) => prev.filter((m) => m.id !== removedId));
          if (lastCopiedIdRef.current === removedId) {
            lastCopiedIdRef.current = null;
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [roomId, syncEnabled, copyLatestFromOthers, applyInvisibleCopy]);

  // Backup: poll latest teammate snippet and invisible-copy (in case realtime fires before uid is ready)
  useEffect(() => {
    if (!syncEnabled) return;

    const tick = () => {
      const uid = currentUserIdRef.current;
      if (!uid) return;
      const latest = messagesRef.current.find((m) => m.user_id !== uid);
      if (latest) void applyInvisibleCopy(latest.content, latest.id);
    };

    const id = window.setInterval(tick, RECEIVE_POLL_MS);
    return () => window.clearInterval(id);
  }, [syncEnabled, applyInvisibleCopy]);

  useEffect(() => {
    if (!syncEnabled) return;

    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      const text = await readClipboard();
      if (!text?.trim()) return;
      const trimmed = text.trim();
      if (trimmed === lastSharedTextRef.current) return;
      if (trimmed === lastReceivedTextRef.current) return;
      await shareToRoom(trimmed, true);
    };

    const id = window.setInterval(() => void poll(), CLIPBOARD_POLL_MS);
    return () => window.clearInterval(id);
  }, [syncEnabled, shareToRoom]);

  const handleEnableSync = () => {
    setSyncEnabled(true);
    setClipboardSyncEnabled(true);
    void copyLatestFromOthers(messages);
  };

  const handleToggleSync = async () => {
    if (!syncEnabled) {
      const ok = await writeClipboard(" ");
      if (!ok) {
        toast.error(
          "Enable clipboard sync using the button above, or allow clipboard in browser settings.",
        );
        return;
      }
      setSyncEnabled(true);
      setClipboardSyncEnabled(true);
      await copyLatestFromOthers(messages);
      return;
    }
    setSyncEnabled(false);
    setClipboardSyncEnabled(false);
  };

  const handleSend = () => void shareToRoom(content, false);

  const handlePasteInCompose = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (!syncRef.current || !pasted.trim()) return;
    window.setTimeout(() => void shareToRoom(pasted, true), 0);
  };

  const handlePasteFromClipboard = async () => {
    const text = await readClipboard();
    if (!text?.trim()) {
      toast.error(
        "Could not read clipboard. Enable clipboard sync above, or paste with Ctrl+V.",
      );
      return;
    }
    setContent(text);
    if (syncEnabled) {
      await shareToRoom(text, true);
    } else {
      toast.success("Pasted into compose. Click Share to room or enable sync.");
    }
  };

  const handleManualCopy = async (text: string, messageId: string) => {
    const ok = await applyInvisibleCopy(text, messageId);
    if (ok) toast.success("Copied to clipboard.");
    else toast.error("Clipboard blocked — click anywhere on this page, then try again.");
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (deletingId) return;
    setDeletingId(messageId);
    try {
      const result = await deleteClipboardMessage(messageId);
      if (!result.ok) {
        toast.error(
          result.message.includes("policy") || result.message.includes("403")
            ? "Delete not allowed yet. Run supabase_migrate_delete_messages.sql in Supabase SQL Editor."
            : result.message,
        );
        return;
      }
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      if (lastCopiedIdRef.current === messageId) lastCopiedIdRef.current = null;
      toast.success("Snippet deleted.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAll = async () => {
    if (clearingAll || messages.length === 0) return;
    if (!window.confirm("Delete all snippets in this room? This cannot be undone.")) {
      return;
    }
    setClearingAll(true);
    try {
      const result = await deleteAllClipboardMessages(roomId);
      if (!result.ok) {
        toast.error(
          result.message.includes("policy") || result.message.includes("403")
            ? "Delete not allowed yet. Run supabase_migrate_delete_messages.sql in Supabase SQL Editor."
            : result.message,
        );
        return;
      }
      setMessages([]);
      lastCopiedIdRef.current = null;
      toast.success("All snippets cleared.");
    } finally {
      setClearingAll(false);
    }
  };

  return (
    <div className="space-y-3">
      {!syncEnabled && (
        <ClipboardPermissionBanner onEnabled={handleEnableSync} />
      )}

      {syncEnabled && (
        <p className="rounded-lg border border-emerald-800/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          Invisible copy is on — when a teammate shares, your system clipboard updates
          silently. Paste anywhere with Ctrl+V. Keep this tab open; click the page once
          if paste is empty after a share.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="flex min-h-[260px] flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-4 shadow-lg shadow-slate-950/50">
          <header className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-50">
                Clipboard stream
              </h2>
              <p className="text-xs text-slate-400">
                Teammate shares appear here and copy to your clipboard automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearAll()}
                  disabled={clearingAll}
                  className="rounded-full border border-red-900/60 bg-red-950/40 px-3 py-1.5 text-xs font-medium text-red-200 transition hover:border-red-700 hover:bg-red-950/70 disabled:opacity-60"
                >
                  {clearingAll ? "Clearing…" : "Clear all"}
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleSync}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  syncEnabled
                    ? "border-brand-500 bg-brand-600/20 text-brand-100 shadow-inner shadow-brand-500/40"
                    : "border-slate-700 bg-slate-900/80 text-slate-200 hover:border-slate-500"
                }`}
              >
                <span
                  className={`inline-flex h-3 w-3 rounded-full transition ${
                    syncEnabled ? "bg-brand-400" : "bg-slate-600"
                  }`}
                />
                Invisible copy
              </button>
            </div>
          </header>
          <div className="relative flex-1 overflow-hidden rounded-xl border border-slate-800/60 bg-slate-950/60">
            <div className="scrollbar-thin scrollbar-thumb-slate-700/80 scrollbar-track-slate-900/80 flex h-full flex-col gap-2 overflow-y-auto p-3">
              {messages.length === 0 && (
                <p className="py-10 text-center text-xs text-slate-500">
                  No snippets yet. Enable invisible copy and share from the other side.
                </p>
              )}
              {messages.map((m) => (
                <article
                  key={m.id}
                  className="group rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-xs transition hover:border-slate-600 hover:bg-slate-900"
                >
                  <header className="mb-1.5 flex items-center justify-between gap-2 text-[0.7rem] text-slate-400">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-100">
                        {m.users?.name ?? "Unknown"}
                      </span>
                      <span>·</span>
                      <span>
                        {format(
                          new Date(m.created_at),
                          "MMM d, HH:mm:ss",
                        ).toString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => void handleManualCopy(m.content, m.id)}
                        className="rounded-full border border-slate-700 px-2 py-1 text-[0.65rem] font-semibold text-slate-200 hover:border-brand-500 hover:bg-brand-600/20"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteMessage(m.id)}
                        disabled={deletingId === m.id}
                        className="rounded-full border border-red-900/50 px-2 py-1 text-[0.65rem] font-semibold text-red-300 hover:border-red-600 hover:bg-red-950/50 disabled:opacity-60"
                        title="Delete snippet"
                      >
                        {deletingId === m.id ? "…" : "Delete"}
                      </button>
                    </div>
                  </header>
                  <pre className="whitespace-pre-wrap break-words rounded-md bg-slate-950/70 p-2 text-[0.72rem] text-slate-100">
                    {m.content}
                  </pre>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="flex min-h-[260px] flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-4 shadow-lg shadow-slate-950/50">
          <header className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-50">
                Share from clipboard
              </h2>
              <p className="text-xs text-slate-400">
                Copy on your desktop or paste here — the room syncs automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              className="shrink-0 rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-[0.7rem] font-medium text-slate-200 hover:border-brand-500 hover:bg-brand-600/20"
            >
              Read clipboard
            </button>
          </header>
          <textarea
            className="min-h-[180px] flex-1 resize-none rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 outline-none ring-brand-500/60 transition placeholder:text-slate-600 focus:border-brand-500 focus:ring-2"
            placeholder="Paste code here (auto-shares when sync is on)…"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onPaste={handlePasteInCompose}
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[0.7rem] text-slate-500">
              Manual share only if sync is off.
            </p>
            <button
              type="button"
              onClick={handleSend}
              disabled={sending || !content.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-slate-50 shadow-md shadow-brand-600/40 transition hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sending ? "Sharing…" : "Share to room"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
