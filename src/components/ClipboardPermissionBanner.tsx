import { useState } from "react";
import toast from "react-hot-toast";
import {
  requestClipboardAccess,
  setClipboardSyncEnabled,
} from "../utils/clipboard";

type Props = {
  onEnabled: () => void;
};

export function ClipboardPermissionBanner({ onEnabled }: Props) {
  const [dismissed, setDismissed] = useState(false);
  const [enabling, setEnabling] = useState(false);

  if (dismissed) return null;

  const handleEnable = async () => {
    setEnabling(true);
    try {
      const ok = await requestClipboardAccess();
      if (!ok) {
        toast.error(
          "Clipboard access was blocked. Allow clipboard in your browser, then try again.",
        );
        return;
      }
      setClipboardSyncEnabled(true);
      onEnabled();
      toast.success(
        "Clipboard sync on — paste or copy on your machine to share; teammates’ snippets copy to you automatically.",
      );
    } finally {
      setEnabling(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-700/50 bg-brand-950/40 px-4 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-brand-100">Enable two-way clipboard sync</p>
        <p className="mt-0.5 text-xs text-brand-200/80">
          Both teammates must click this once per browser. Then: you copy or paste
          → room updates → the other person&apos;s clipboard updates automatically.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800/80"
        >
          Not now
        </button>
        <button
          type="button"
          onClick={handleEnable}
          disabled={enabling}
          className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-slate-50 shadow-md shadow-brand-600/40 hover:bg-brand-500 disabled:opacity-60"
        >
          {enabling ? "Enabling…" : "Enable clipboard sync"}
        </button>
      </div>
    </div>
  );
}
