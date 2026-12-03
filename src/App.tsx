import {
  AlertTriangle,
  Check,
  CloudOff,
  Download,
  FolderOpen,
  HardDriveDownload,
  Loader2,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sun,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { Button, copyText, cx, Kbd } from "./components/ui";
import { ago } from "./lib/format";
import { q } from "./lib/model";
import { go, useRoute, type View } from "./lib/route";
import { UIProvider, useUI, useQ } from "./store";
import { Board } from "./views/Board";
import { Commands } from "./views/Commands";
import { Help } from "./views/Help";
import { PullToRefresh } from "./components/PullToRefresh";
import { Overview } from "./views/Overview";
import { Rules } from "./views/Rules";
import { Sessions } from "./views/Sessions";
import { Wikis } from "./views/Wikis";

export default function App() {
  return (
    <UIProvider>
      <Shell />
    </UIProvider>
  );
}

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const s = localStorage.getItem("pwui.theme");
    return s === "dark" || s === "light"
      ? s
      : matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("pwui.theme", theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))] as const;
}

const REBUILD = `sqlite3 ~/.pro-workflow/data.db "INSERT INTO learnings_fts(learnings_fts) VALUES('rebuild'); INSERT INTO wiki_pages_fts(wiki_pages_fts) VALUES('rebuild');"`;

function Shell() {
  const route = useRoute();
  const db = useUI();
  const { source, openFile, openPicker, toasts, ftsStale } = db;
  const [theme, toggleTheme] = useTheme();
  const [palette, setPalette] = useState(false);
  const [drag, setDrag] = useState(false);

  useEffect(() => {
    document.title = "Pro Workflow UI";
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);

  // Drop a data.db anywhere to open it.
  useEffect(() => {
    let n = 0;
    const isFile = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
    const enter = (e: DragEvent) => isFile(e) && (n++, setDrag(true));
    const leave = (e: DragEvent) => isFile(e) && --n <= 0 && ((n = 0), setDrag(false));
    const over = (e: DragEvent) => isFile(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!isFile(e)) return;
      e.preventDefault();
      n = 0;
      setDrag(false);
      const f = e.dataTransfer?.files[0];
      if (f) openFile(f);
    };
    addEventListener("dragenter", enter);
    addEventListener("dragleave", leave);
    addEventListener("dragover", over);
    addEventListener("drop", drop);
    return () => {
      removeEventListener("dragenter", enter);
      removeEventListener("dragleave", leave);
      removeEventListener("dragover", over);
      removeEventListener("drop", drop);
    };
  }, [openFile]);

  const counts = useQ((d) => {
    const done = q
      .columns(d)
      .filter((c) => c.is_done)
      .map((c) => c.id);
    return {
      board: q.tasks(d).filter((t) => !done.includes(t.column_id ?? "")).length,
      wikis: d.count("wikis"),
      rules: d.count("learnings"),
      sessions: d.count("sessions"),
    };
  });
  const tabs: [View, string, number?][] = [
    ["overview", "Overview"],
    ["board", "Board", counts.board],
    ["wikis", "Wikis", counts.wikis],
    ["rules", "Rules", counts.rules],
    ["sessions", "Sessions", counts.sessions],
    ["commands", "Commands"],
    ["help", "Help"],
  ];

  const actions = useMemo(
    () => [
      {
        id: "a-open",
        group: "Actions",
        label: "Open data.db…",
        icon: <FolderOpen size={14} />,
        run: openPicker,
      },
      {
        id: "a-theme",
        group: "Actions",
        label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        icon: theme === "dark" ? <Sun size={14} /> : <Moon size={14} />,
        run: toggleTheme,
      },
      {
        id: "a-dl",
        group: "Actions",
        label: "Download a copy of the database",
        icon: <Download size={14} />,
        run: db.download,
      },
    ],
    [openPicker, theme, toggleTheme, db.download],
  );

  return (
    <div className="min-h-screen">
      <PullToRefresh />
      <header className="sticky top-0 z-20 border-b border-line bg-panel/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-2.5 sm:px-6">
          <button
            type="button"
            onClick={() => go("overview")}
            className="flex items-center gap-2 text-[15px] font-semibold"
          >
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden className="text-accent">
              <rect
                x="2"
                y="3.5"
                width="18"
                height="15"
                rx="3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <path
                d="M6.5 8.5h9M6.5 11.5h5.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <circle cx="16" cy="14.5" r="1.6" fill="var(--ochre)" />
            </svg>
            Pro Workflow{" "}
            <span className="font-read text-[17px] font-medium italic text-accent">UI</span>
          </button>
          <SourceStatus />
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPalette(true)}
              className="hidden h-8 w-56 items-center gap-2 rounded-md border border-line bg-bg px-2.5 text-[13px] text-muted hover:border-accent md:flex"
            >
              <Search size={14} />
              <span className="flex-1 text-left">Search or create…</span>
              <Kbd>⌘K</Kbd>
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 md:hidden"
              aria-label="Search"
              onClick={() => setPalette(true)}
            >
              <Search size={16} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Toggle theme"
              onClick={toggleTheme}
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </Button>
            <SaveActions />
          </div>
        </div>
        <nav
          role="tablist"
          className="mx-auto flex max-w-[1400px] gap-1 overflow-x-auto overflow-y-hidden px-4 [scrollbar-width:none] sm:px-6"
        >
          {tabs.map(([k, l, n]) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={route.view === k}
              onClick={() => go(k)}
              className={cx(
                "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors",
                route.view === k
                  ? "border-accent text-fg"
                  : "border-transparent text-muted hover:text-fg",
              )}
            >
              {l}
              {n != null && <span className="font-mono text-[11px] text-muted">{n}</span>}
            </button>
          ))}
        </nav>
      </header>

      {ftsStale && source.mode === "file" && (
        <div className="border-b border-line bg-ochre-soft text-ochre">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-2 px-4 py-2 text-[12.5px] sm:px-6">
            <AlertTriangle size={14} />
            <span className="flex-1">
              You changed rules or wiki pages. Browser SQLite can't update Pro Workflow's FTS5
              search index, so after saving, rebuild it once:
            </span>
            <Button
              size="sm"
              onClick={() => (copyText(REBUILD), db.toast("Rebuild command copied", "good"))}
            >
              Copy rebuild command
            </Button>
          </div>
        </div>
      )}

      <main key={route.view} className="anim-in mx-auto max-w-[1400px] px-4 pt-6 pb-20 sm:px-6">
        {route.view === "overview" && <Overview />}
        {route.view === "board" && <Board parts={route.parts} />}
        {route.view === "wikis" && <Wikis parts={route.parts} />}
        {route.view === "rules" && <Rules parts={route.parts} />}
        {route.view === "sessions" && <Sessions parts={route.parts} />}
        {route.view === "commands" && <Commands parts={route.parts} />}
        {route.view === "help" && <Help />}
      </main>

      <footer className="mx-auto max-w-[1400px] px-4 pb-8 text-[11px] text-muted sm:px-6">
        Pro Workflow UI · MIT licensed · your data never leaves this machine
      </footer>

      {palette && <CommandPalette onClose={() => setPalette(false)} actions={actions} />}
      {drag && (
        <div className="pointer-events-none fixed inset-0 z-[60] grid place-items-center border-4 border-dashed border-accent bg-accent/15 text-[18px] font-semibold text-accent">
          Drop data.db to open it
        </div>
      )}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-[70] flex flex-col items-end gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              "anim-pop pointer-events-auto max-w-sm rounded-lg border bg-panel px-3.5 py-2.5 text-[13px] shadow-card",
              t.tone === "bad" ? "border-bad/50 text-bad" : "border-line",
            )}
          >
            {t.tone === "good" && <Check size={13} className="mr-1.5 inline text-good" />}
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function SourceStatus() {
  const { source, sync } = useUI();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, []);
  const kb = source.size ? `${(source.size / 1024).toFixed(0)} KB` : "";
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 truncate font-mono text-[12px] text-muted">
      {source.mode === "demo" && (
        <>
          <span className="rounded bg-ochre-soft px-1.5 py-px font-medium text-ochre">
            Example data
          </span>
          <span className="hidden truncate lg:inline">
            open your <b className="font-medium text-fg">~/.pro-workflow/data.db</b> to see your own
          </span>
        </>
      )}
      {source.mode === "file" && (
        <>
          <b className="truncate font-medium text-fg">{source.name}</b>
          <span className="hidden sm:inline">· {kb}</span>
          {sync.dirty > 0 ? (
            <span className="text-ochre">· {sync.dirty} unsaved</span>
          ) : sync.state === "saved" ? (
            <span className="text-good">· saved</span>
          ) : null}
        </>
      )}
      {source.mode === "server" && (
        <>
          <span className="relative flex size-2">
            {sync.state !== "error" && (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-good opacity-50" />
            )}
            <span
              className={cx(
                "relative inline-flex size-2 rounded-full",
                sync.state === "error" ? "bg-bad" : "bg-good",
              )}
            />
          </span>
          <span className="text-fg">Live</span>
          <b className="hidden truncate font-medium text-fg sm:inline">{source.name}</b>
          <span className="hidden md:inline">· {kb}</span>
          {sync.state === "saving" || sync.state === "pending" ? (
            <span className="inline-flex items-center gap-1">
              <Loader2 size={11} className="animate-spin" /> saving
            </span>
          ) : sync.state === "error" ? (
            <span className="text-bad" title={sync.error}>
              · not saved
            </span>
          ) : sync.at ? (
            <span className="text-good">· saved {ago(new Date(sync.at).toISOString())}</span>
          ) : null}
        </>
      )}
    </div>
  );
}

function SaveActions() {
  const {
    source,
    sync,
    openPicker,
    saveBack,
    download,
    canWriteBack,
    retrySync,
    reloadFromServer,
    useExample,
  } = useUI();
  if (source.mode === "server")
    return (
      <>
        {sync.state === "error" && (
          <Button variant="danger" onClick={retrySync} title={sync.error}>
            <CloudOff size={14} /> Retry
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Reload from data.db"
          title="Reload from data.db"
          onClick={reloadFromServer}
        >
          <RefreshCw size={15} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Download a copy"
          title="Download a copy"
          onClick={download}
        >
          <HardDriveDownload size={15} />
        </Button>
      </>
    );
  return (
    <>
      {source.mode === "file" && (
        <>
          {canWriteBack && (
            <Button
              variant={sync.dirty ? "primary" : "default"}
              disabled={!sync.dirty}
              onClick={() =>
                confirm(
                  "Write your changes back to this file?\n\nOnly do this while no Claude Code session is running; Pro Workflow may be writing to it.",
                ) && saveBack()
              }
            >
              <Save size={14} /> Save
            </Button>
          )}
          <Button
            variant={sync.dirty && !canWriteBack ? "primary" : "ghost"}
            size={sync.dirty && !canWriteBack ? "md" : "icon"}
            className={sync.dirty && !canWriteBack ? "" : "size-8"}
            aria-label="Download"
            title="Download updated data.db"
            onClick={download}
          >
            <Download size={15} />
            {sync.dirty > 0 && !canWriteBack && "Download"}
          </Button>
        </>
      )}
      {source.mode === "demo" && (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Reset example"
          title="Reset example data"
          onClick={() => confirm("Reset the example data?") && useExample()}
        >
          <RotateCcw size={15} />
        </Button>
      )}
      <Button variant={source.mode === "demo" ? "primary" : "default"} onClick={openPicker}>
        <FolderOpen size={14} /> {source.mode === "demo" ? "Open data.db" : "Open…"}
      </Button>
    </>
  );
}
