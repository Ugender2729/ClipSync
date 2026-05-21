import { useCallback, useEffect, useRef } from "react";
import { invisibleCopyToClipboard } from "../utils/clipboard";

/**
 * Queues clipboard writes when the browser blocks them (no user gesture).
 * Flushes on focus, visibility, or any pointer/keyboard activity on the page.
 */
export function useInvisibleClipboard(enabled: boolean) {
  const pendingRef = useRef<{ text: string; messageId: string } | null>(null);
  const flushingRef = useRef(false);

  const flushPending = useCallback(async () => {
    if (!enabled || !pendingRef.current || flushingRef.current) return false;
    flushingRef.current = true;
    const { text } = pendingRef.current;
    try {
      const ok = await invisibleCopyToClipboard(text);
      if (ok) {
        pendingRef.current = null;
        return true;
      }
      return false;
    } finally {
      flushingRef.current = false;
    }
  }, [enabled]);

  const copyInvisible = useCallback(
    async (text: string, messageId: string): Promise<boolean> => {
      if (!enabled) return false;

      const ok = await invisibleCopyToClipboard(text);
      if (ok) {
        pendingRef.current = null;
        return true;
      }

      pendingRef.current = { text, messageId };
      void flushPending();
      return false;
    },
    [enabled, flushPending],
  );

  useEffect(() => {
    if (!enabled) {
      pendingRef.current = null;
      return;
    }

    const tryFlush = () => void flushPending();

    window.addEventListener("focus", tryFlush);
    window.addEventListener("pointerdown", tryFlush, true);
    window.addEventListener("keydown", tryFlush, true);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") tryFlush();
    });

    const interval = window.setInterval(tryFlush, 400);

    return () => {
      window.removeEventListener("focus", tryFlush);
      window.removeEventListener("pointerdown", tryFlush, true);
      window.removeEventListener("keydown", tryFlush, true);
      window.clearInterval(interval);
    };
  }, [enabled, flushPending]);

  return { copyInvisible, flushPending, hasPending: () => !!pendingRef.current };
}
