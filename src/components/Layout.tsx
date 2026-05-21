import { useState } from "react";
import type { PropsWithChildren } from "react";
import { Link } from "react-router-dom";
import { useSupabaseSession } from "../supabase/SupabaseProvider";

export function Layout({ children }: PropsWithChildren) {
  const { anonymousDisabled } = useSupabaseSession();
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const showBanner = anonymousDisabled && !bannerDismissed;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-6">
        {showBanner && (
          <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber-800/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
            <div className="flex-1">
              <p className="font-medium text-amber-200">
                Anonymous sign-in is disabled in your Supabase project.
              </p>
              <p className="mt-1 text-xs text-amber-200/80">
                Enable it so ClipSync can sign you in automatically: Supabase
                Dashboard → Authentication → Providers → Anonymous → Enable.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              className="rounded px-2 py-1 text-amber-300 hover:bg-amber-800/40"
              aria-label="Dismiss"
            >
              Dismiss
            </button>
          </div>
        )}
        <header className="mb-6 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-lg font-bold shadow-lg shadow-brand-600/40">
              C
            </span>
            <div className="flex flex-col leading-tight">
              <span className="text-base font-semibold tracking-tight">
                ClipSync
              </span>
              <span className="text-xs text-slate-400">
                Secure realtime team clipboard
              </span>
            </div>
          </Link>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="mt-10 border-t border-slate-800 pt-4 text-xs text-slate-500">
          Built for small teams. Rooms are isolated; no public listing.
        </footer>
      </div>
    </div>
  );
}

