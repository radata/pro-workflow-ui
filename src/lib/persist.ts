import type { FileWrite, Op } from "./db";

/* ---------- IndexedDB: remembers the working copy in this browser ---------- */
type Saved = {
  bytes: Uint8Array;
  meta: { name: string; size: number; loadedAt: string; mode: "file" | "demo" };
  handle?: FileSystemFileHandle;
  dirty?: number;
  ftsStale?: boolean;
};
const open = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("pwui", 2);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains("f")) r.result.createObjectStore("f");
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
export const idb = {
  async put(v: Saved) {
    try {
      const d = await open();
      await new Promise<void>((ok, no) => {
        const t = d.transaction("f", "readwrite");
        t.objectStore("f").put(v, "last");
        t.oncomplete = () => ok();
        t.onerror = () => no(t.error);
      });
    } catch (e) {
      console.warn("[pwui] could not cache the working copy", e);
    }
  },
  async get(): Promise<Saved | null> {
    try {
      // Some browsers (private modes, sandboxed frames) never answer; don't let that block boot.
      const d = await Promise.race([
        open(),
        new Promise<never>((_, no) => setTimeout(() => no(new Error("IndexedDB timeout")), 2500)),
      ]);
      return await new Promise((ok) => {
        const r = d.transaction("f").objectStore("f").get("last");
        r.onsuccess = () => ok((r.result as Saved) || null);
        r.onerror = () => ok(null);
      });
    } catch {
      return null;
    }
  },
  async del() {
    try {
      const d = await open();
      d.transaction("f", "readwrite").objectStore("f").delete("last");
    } catch {
      /* ignore */
    }
  },
};

/* ---------- UI server (optional): replays changes onto the live data.db ---------- */
export type ServerInfo = {
  ok: true;
  db: string;
  home?: string;
  size: number;
  mtime: number;
  writeFiles: boolean;
  version: string;
};

// Opening UI once with ?token=… remembers the server token in this browser.
{
  const u = new URL(location.href);
  const t = u.searchParams.get("token");
  if (t) {
    localStorage.setItem("pwui.token", t);
    u.searchParams.delete("token");
    history.replaceState(null, "", u.toString());
  }
}
const token = () => localStorage.getItem("pwui.token") || "";
const headers = (extra: Record<string, string> = {}) => ({
  ...(token() ? { "x-pwui-token": token() } : {}),
  ...extra,
});

export const server = {
  async health(timeout = 1500): Promise<ServerInfo | null> {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), timeout);
      const r = await fetch("/api/health", {
        signal: ctl.signal,
        headers: headers(),
        cache: "no-store",
      });
      clearTimeout(t);
      if (!r.ok || !r.headers.get("content-type")?.includes("json")) return null;
      const j = await r.json();
      return j?.ok && j?.service === "pro-workflow-ui" ? j : null;
    } catch {
      return null;
    }
  },
  async snapshot(): Promise<Uint8Array> {
    const r = await fetch("/api/snapshot", { headers: headers(), cache: "no-store" });
    if (!r.ok) throw new Error(`Snapshot failed (${r.status}): ${await r.text()}`);
    return new Uint8Array(await r.arrayBuffer());
  },
  async apply(ops: Op[], files: FileWrite[]) {
    const r = await fetch("/api/apply", {
      method: "POST",
      headers: headers({ "content-type": "application/json" }),
      body: JSON.stringify({ ops, files }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || `Save failed (${r.status})`);
    return j as { ok: true; applied: number; filesWritten: string[]; fileErrors: string[] };
  },
};

/* ---------- File System Access (Chromium): write straight back to the picked file ---------- */
type PickerWindow = Window & {
  showOpenFilePicker?: (o?: unknown) => Promise<FileSystemFileHandle[]>;
};
export const canPick = () =>
  typeof (window as PickerWindow).showOpenFilePicker === "function" && window.self === window.top;

export async function pickFile(): Promise<{ file: File; handle: FileSystemFileHandle } | null> {
  const [handle] = await (window as PickerWindow).showOpenFilePicker!({
    types: [
      {
        description: "SQLite database",
        accept: { "application/octet-stream": [".db", ".sqlite", ".sqlite3"] },
      },
    ],
  });
  if (!handle) return null;
  return { handle, file: await handle.getFile() };
}

export async function writeHandle(handle: FileSystemFileHandle, bytes: Uint8Array) {
  const h = handle as FileSystemFileHandle & {
    queryPermission?: (o: unknown) => Promise<string>;
    requestPermission?: (o: unknown) => Promise<string>;
  };
  if (h.queryPermission && (await h.queryPermission({ mode: "readwrite" })) !== "granted") {
    if ((await h.requestPermission!({ mode: "readwrite" })) !== "granted")
      throw new Error("Write permission was not granted.");
  }
  const w = await handle.createWritable();
  await w.write(bytes as BlobPart);
  await w.close();
}

export function downloadBytes(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: "application/vnd.sqlite3" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
