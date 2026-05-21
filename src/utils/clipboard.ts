const SYNC_KEY = "clipsync-clipboard-sync";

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

/** @deprecated use getClipboardSyncEnabled */
export function getAutoCopyPreference(): boolean {
  return getClipboardSyncEnabled();
}

/** @deprecated use setClipboardSyncEnabled */
export function setAutoCopyPreference(enabled: boolean): void {
  setClipboardSyncEnabled(enabled);
}

/** Prime read/write permission (requires user gesture). */
export async function requestClipboardAccess(): Promise<boolean> {
  if (!navigator.clipboard?.writeText) return false;
  try {
    await navigator.clipboard.writeText(" ");
    if (navigator.clipboard.readText) {
      try {
        await navigator.clipboard.readText();
      } catch {
        // read permission may be denied even when write works
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function writeClipboard(text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function readClipboard(): Promise<string | null> {
  if (!navigator.clipboard?.readText) return null;
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
