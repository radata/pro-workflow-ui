import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { UIDB, getSQL, touchesFts, type FileWrite, type Op } from "./lib/db";
import { buildDemo } from "./lib/demo";
import {
  canPick,
  downloadBytes,
  idb,
  pickFile,
  server,
  writeHandle,
  type ServerInfo,
} from "./lib/persist";

export type Mode = "demo" | "file" | "server";
export type Source = {
  mode: Mode;
  name: string;
  size: number;
  loadedAt: string;
  server?: ServerInfo;
  handle?: FileSystemFileHandle;
};
export type SyncState = {
  state: "idle" | "pending" | "saving" | "saved" | "error";
  /** Changes not yet written to the real file (file/demo mode) or server queue length. */
  dirty: number;
  at?: number;
  error?: string;
};
type Toast = { id: number; text: string; tone?: "bad" | "good" };

type Ctx = {
  ready: boolean;
  fatal: string | null;
  db: UIDB;
  v: number;
  source: Source;
  sync: SyncState;
  ftsStale: boolean;
  canWriteBack: boolean;
  mutate: (ops: Op[], files?: FileWrite[], okText?: string) => boolean;
  openFile: (f: File, handle?: FileSystemFileHandle) => Promise<void>;
  openPicker: () => Promise<void>;
  saveBack: () => Promise<void>;
  download: () => void;
  useExample: () => Promise<void>;
  retrySync: () => void;
  reloadFromServer: () => Promise<void>;
  toast: (text: string, tone?: Toast["tone"]) => void;
  toasts: Toast[];
};

const UICtx = createContext<Ctx | null>(null);
export const useUI = () => {
  const c = useContext(UICtx);
  if (!c) throw new Error("useUI outside provider");
  return c;
};
/** Memoised query that re-runs whenever the database changes. */
export function useQ<T>(fn: (d: UIDB) => T, deps: unknown[] = []): T {
  const { db, v } = useUI();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => fn(db), [db, v, ...deps]);
}

export function UIProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<UIDB | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [v, setV] = useState(0);
  const [source, setSource] = useState<Source>({
    mode: "demo",
    name: "example",
    size: 0,
    loadedAt: "",
  });
  const [sync, setSync] = useState<SyncState>({ state: "idle", dirty: 0 });
  const [ftsStale, setFtsStale] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dbRef = useRef<UIDB | null>(null);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const queue = useRef<{ ops: Op[]; files: FileWrite[] }>({ ops: [], files: [] });
  const flushTimer = useRef<number>(0);
  const cacheTimer = useRef<number>(0);
  const flushing = useRef(false);
  const lastMtime = useRef(0);
  const dirtyRef = useRef(0);
  const ftsRef = useRef(false);
  ftsRef.current = ftsStale;

  const toast = useCallback((text: string, tone?: Toast["tone"]) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  const swap = useCallback((next: UIDB, src: Source) => {
    dbRef.current?.close();
    dbRef.current = next;
    setDb(next);
    setSource(src);
    setV((x) => x + 1);
  }, []);

  const cache = useCallback((dirty: number) => {
    clearTimeout(cacheTimer.current);
    cacheTimer.current = window.setTimeout(() => {
      const d = dbRef.current;
      const s = sourceRef.current;
      if (!d || s.mode === "server") return;
      const bytes = d.export();
      idb.put({
        bytes,
        meta: {
          name: s.name,
          size: bytes.length,
          loadedAt: s.loadedAt,
          mode: s.mode === "demo" ? "demo" : "file",
        },
        handle: s.handle,
        dirty,
        ftsStale: ftsRef.current && dirty > 0,
      });
    }, 700);
  }, []);

  /* ---------- server sync ---------- */
  const loadSnapshot = useCallback(
    async (info: ServerInfo) => {
      const bytes = await server.snapshot();
      const d = await UIDB.fromBytes(bytes);
      const mig = d.uiMigrations();
      if (mig.length) {
        d.apply(mig);
        await server.apply(mig, []);
      }
      lastMtime.current = info.mtime;
      swap(d, {
        mode: "server",
        name: info.db,
        size: bytes.length,
        loadedAt: new Date().toISOString(),
        server: info,
      });
    },
    [swap],
  );

  const flush = useCallback(async () => {
    if (flushing.current || !queue.current.ops.length) return;
    flushing.current = true;
    const batch = queue.current;
    queue.current = { ops: [], files: [] };
    setSync({ state: "saving", dirty: batch.ops.length });
    try {
      const r = (await server.apply(batch.ops, batch.files)) as Awaited<
        ReturnType<typeof server.apply>
      > & { mtime?: number };
      if (r.mtime) lastMtime.current = r.mtime;
      if (r.fileErrors?.length)
        toast(
          `Saved to the database, but ${r.fileErrors.length} markdown file(s) could not be written: ${r.fileErrors[0]}`,
          "bad",
        );
      setSync({
        state: queue.current.ops.length ? "pending" : "saved",
        dirty: queue.current.ops.length,
        at: Date.now(),
      });
      // Pro Workflow tables use autoincrement ids; pull a fresh snapshot so local ids match the file.
      const inserted = batch.ops.some((o) => /^\s*INSERT/i.test(o.sql) && !/\bpwui_/i.test(o.sql));
      if (inserted && !queue.current.ops.length) {
        const info = await server.health();
        if (info) await loadSnapshot(info);
      }
    } catch (e) {
      queue.current = {
        ops: [...batch.ops, ...queue.current.ops],
        files: [...batch.files, ...queue.current.files],
      };
      setSync({ state: "error", dirty: queue.current.ops.length, error: (e as Error).message });
    } finally {
      flushing.current = false;
      if (queue.current.ops.length && sourceRef.current.mode === "server") {
        clearTimeout(flushTimer.current);
        flushTimer.current = window.setTimeout(flush, 600);
      }
    }
  }, [loadSnapshot, toast]);

  // Live view: pick up rules and sessions Claude Code writes while UI is open.
  useEffect(() => {
    if (source.mode !== "server") return;
    const t = setInterval(async () => {
      if (document.hidden || flushing.current || queue.current.ops.length) return;
      const info = await server.health(3000);
      if (info && info.mtime !== lastMtime.current) {
        try {
          await loadSnapshot(info);
        } catch {
          /* next tick */
        }
      }
    }, 8000);
    return () => clearInterval(t);
  }, [source.mode, loadSnapshot]);

  /* ---------- mutations ---------- */
  const mutate = useCallback(
    (ops: Op[], files: FileWrite[] = [], okText?: string) => {
      const d = dbRef.current;
      if (!d || !ops.length) return false;
      try {
        d.apply(ops);
      } catch (e) {
        toast(`Could not save: ${(e as Error).message}`, "bad");
        return false;
      }
      setV((x) => x + 1);
      if (okText) toast(okText, "good");
      const s = sourceRef.current;
      if (s.mode === "server") {
        queue.current.ops.push(...ops);
        queue.current.files.push(...files);
        setSync((x) => ({ ...x, state: "pending", dirty: queue.current.ops.length }));
        clearTimeout(flushTimer.current);
        flushTimer.current = window.setTimeout(flush, 500);
      } else {
        dirtyRef.current += 1;
        if (touchesFts(ops) && d.ftsTriggersSuspended) {
          ftsRef.current = true;
          setFtsStale(true);
        }
        setSync({ state: "pending", dirty: dirtyRef.current, at: Date.now() });
        cache(dirtyRef.current);
      }
      return true;
    },
    [cache, flush, toast],
  );

  /* ---------- opening ---------- */
  const openBytes = useCallback(
    async (
      bytes: Uint8Array,
      meta: { name: string; size: number; loadedAt: string },
      mode: "file" | "demo",
      handle?: FileSystemFileHandle,
      dirty = 0,
      fts = false,
    ) => {
      const d = await UIDB.fromBytes(bytes);
      if (!d.has("learnings") && !d.has("wikis"))
        toast(
          "Opened, but this file has no Pro Workflow tables. Is it ~/.pro-workflow/data.db?",
          "bad",
        );
      const mig = d.uiMigrations();
      if (mig.length) d.apply(mig);
      dirtyRef.current = dirty;
      ftsRef.current = fts;
      setFtsStale(fts);
      setSync({ state: dirty ? "pending" : "idle", dirty });
      swap(d, { mode, ...meta, handle });
      cache(dirty);
    },
    [cache, swap, toast],
  );

  const useExample = useCallback(async () => {
    const d = await buildDemo();
    dirtyRef.current = 0;
    setFtsStale(false);
    setSync({ state: "idle", dirty: 0 });
    swap(d, { mode: "demo", name: "example", size: 0, loadedAt: new Date().toISOString() });
    cache(0);
  }, [cache, swap]);

  const openFile = useCallback(
    async (f: File, handle?: FileSystemFileHandle) => {
      try {
        if (
          sourceRef.current.mode === "file" &&
          dirtyRef.current &&
          !confirm(
            `You have ${dirtyRef.current} unsaved change(s) in ${sourceRef.current.name}. Open another file and drop them?`,
          )
        )
          return;
        const bytes = new Uint8Array(await f.arrayBuffer());
        await openBytes(
          bytes,
          { name: f.name, size: f.size, loadedAt: new Date().toISOString() },
          "file",
          handle,
        );
        toast(`Opened ${f.name}`, "good");
      } catch (e) {
        toast(`That file isn't a readable SQLite database (${(e as Error).message}).`, "bad");
      }
    },
    [openBytes, toast],
  );

  const openPicker = useCallback(async () => {
    if (canPick()) {
      try {
        const r = await pickFile();
        if (r) await openFile(r.file, r.handle);
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".db,.sqlite,.sqlite3,application/octet-stream";
    input.onchange = () => input.files?.[0] && openFile(input.files[0]);
    input.click();
  }, [openFile]);

  const download = useCallback(() => {
    const d = dbRef.current;
    if (!d) return;
    const bytes = d.export();
    downloadBytes(
      bytes,
      source.mode === "demo" ? "example-data.db" : source.name.split("/").pop() || "data.db",
    );
    if (source.mode !== "server") {
      dirtyRef.current = 0;
      setSync({ state: "saved", dirty: 0, at: Date.now() });
      cache(0);
    }
  }, [cache, source]);

  const saveBack = useCallback(async () => {
    const d = dbRef.current;
    const h = sourceRef.current.handle;
    if (!d || !h) return;
    try {
      await writeHandle(h, d.export());
      dirtyRef.current = 0;
      setSync({ state: "saved", dirty: 0, at: Date.now() });
      cache(0);
      toast(`Saved to ${h.name}`, "good");
    } catch (e) {
      setSync((x) => ({ ...x, state: "error", error: (e as Error).message }));
      toast(`Could not write the file: ${(e as Error).message}`, "bad");
    }
  }, [cache, toast]);

  const reloadFromServer = useCallback(async () => {
    const info = await server.health();
    if (!info) return toast("UI server is not reachable.", "bad");
    await flush();
    await loadSnapshot(info);
    toast("Reloaded from data.db", "good");
  }, [flush, loadSnapshot, toast]);

  /* ---------- boot ---------- */
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        await getSQL();
      } catch (e) {
        setFatal(`Could not start the SQLite engine: ${(e as Error).message}`);
        return;
      }
      const info = await server.health();
      if (off) return;
      if (info) {
        try {
          await loadSnapshot(info);
          return;
        } catch (e) {
          toast(`UI server found but snapshot failed: ${(e as Error).message}`, "bad");
        }
      }
      const last = await idb.get();
      if (last?.bytes) {
        try {
          await openBytes(
            last.bytes,
            last.meta,
            last.meta.mode,
            last.handle,
            last.dirty ?? 0,
            !!last.ftsStale,
          );
          return;
        } catch {
          await idb.del();
        }
      }
      await useExample();
    })();
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warn before closing with unsaved changes.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (
        (source.mode === "server" && queue.current.ops.length) ||
        (source.mode === "file" && dirtyRef.current && sync.state === "error")
      )
        e.preventDefault();
    };
    addEventListener("beforeunload", h);
    return () => removeEventListener("beforeunload", h);
  }, [source.mode, sync.state]);

  const value = useMemo<Ctx | null>(
    () =>
      db
        ? {
            ready: true,
            fatal,
            db,
            v,
            source,
            sync,
            ftsStale,
            canWriteBack: !!source.handle,
            mutate,
            openFile,
            openPicker,
            saveBack,
            download,
            useExample,
            retrySync: () => void flush(),
            reloadFromServer,
            toast,
            toasts,
          }
        : null,
    [
      db,
      fatal,
      v,
      source,
      sync,
      ftsStale,
      mutate,
      openFile,
      openPicker,
      saveBack,
      download,
      useExample,
      flush,
      reloadFromServer,
      toast,
      toasts,
    ],
  );

  if (!value)
    return (
      <div className="grid min-h-screen place-items-center text-muted">
        {fatal ? (
          <p className="max-w-md text-center text-bad">{fatal}</p>
        ) : (
          <p className="font-mono text-xs tracking-wide">Opening Pro Workflow UI…</p>
        )}
      </div>
    );
  return <UICtx.Provider value={value}>{children}</UICtx.Provider>;
}
