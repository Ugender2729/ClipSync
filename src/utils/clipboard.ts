const SYNC_KEY = "clipsync-clipboard-sync";

let hiddenTextarea: HTMLTextAreaElement | null = null;

/** Both auto-copy (teammate → you) and auto-share (you → room) */
export function getClipboardSyncEnabled(): boolean {
  try {
    if (localStorage.getItem(SYNC_KEY) === "true") return true;
    return localStorage.getItem("clipsync-auto-copy") === "true";
  } catch {
    return false;
  }
}

export function setClipboardSyncEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SYNC_KEY, enabled ? "true" : "false");
  } catch {
    // ignore
  }
}

export function getAutoCopyPreference(): boolean {
  return getClipboardSyncEnabled();
}

export function setAutoCopyPreference(enabled: boolean): void {
  setClipboardSyncEnabled(enabled);
}

async function queryClipboardPermission(
  name: "clipboard-read" | "clipboard-write",
): Promise<PermissionState | null> {
  try {
    const result = await navigator.permissions.query({
      name: name as PermissionName,
    });
    return result.state;
  } catch {
    return null;
  }
}

function getHiddenTextarea(): HTMLTextAreaElement {
  if (!hiddenTextarea) {
    hiddenTextarea = document.createElement("textarea");
    hiddenTextarea.setAttribute("aria-hidden", "true");
    hiddenTextarea.tabIndex = -1;
    hiddenTextarea.style.cssText =
      "position:fixed;left:-9999px;top:0;opacity:0;width:1px;height:1px;pointer-events:none;";
    document.body.appendChild(hiddenTextarea);
  }
  return hiddenTextarea;
}

/** Fallback when Clipboard API is blocked (common without a recent user gesture). */
function copyViaExecCommand(text: string): boolean {
  try {
    const el = getHiddenTextarea();
    el.value = text;
    el.focus({ preventScroll: true });
    el.select();
    el.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  }
}

/**
 * Copy text to the system clipboard without UI. Tries several strategies
 * browsers allow outside a direct click handler.
 */
export async function invisibleCopyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // continue to fallbacks
    }
  }

  if (copyViaExecCommand(text)) return true;

  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    try {
      const item = new ClipboardItem({
        "text/plain": new Blob([text], { type: "text/plain" }),
      });
      await navigator.clipboard.write([item]);
      return true;
    } catch {
      // fall through
    }
  }

  return false;
}

/** Prime read/write permission (requires user gesture). */
export async function requestClipboardAccess(): Promise<boolean> {
  if (!navigator.clipboard?.writeText && !document.queryCommandSupported?.("copy")) {
    return false;
  }

  const writePerm = await queryClipboardPermission("clipboard-write");
  const readPerm = await queryClipboardPermission("clipboard-read");

  try {
    const ok = await invisibleCopyToClipboard(" ");
    if (!ok) return false;

    if (navigator.clipboard?.readText && readPerm !== "denied") {
      try {
        await navigator.clipboard.readText();
      } catch {
        // read optional
      }
    }
    return true;
  } catch {
    return writePerm === "granted" || readPerm === "granted";
  }
}

export async function writeClipboard(text: string): Promise<boolean> {
  return invisibleCopyToClipboard(text);
}

export async function readClipboard(): Promise<string | null> {
  if (!navigator.clipboard?.readText) return null;
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
