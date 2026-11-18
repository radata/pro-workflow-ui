import {
  BookOpen,
  FileText,
  Folder,
  GraduationCap,
  LayoutGrid,
  Plus,
  Search,
  SquareCheck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { colorOf, q, task } from "../lib/model";
import { go, type View } from "../lib/route";
import { useUI } from "../store";
import { cx, Kbd } from "./ui";

type Item = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  run: () => void;
};

export function CommandPalette({ onClose, actions }: { onClose: () => void; actions: Item[] }) {
  const { db, mutate } = useUI();
  const [s, setS] = useState("");
  const [i, setI] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const items = useMemo(() => {
    const qq = s.toLowerCase().trim();
    const m = (x: string | null | undefined) =>
      !qq ||
      String(x ?? "")
        .toLowerCase()
        .includes(qq);
    const views: [View, string][] = [
      ["overview", "Overview"],
      ["board", "Board"],
      ["wikis", "Wikis"],
      ["rules", "Rules"],
      ["sessions", "Sessions"],
      ["commands", "Commands"],
      ["help", "Help"],
    ];
    const out: Item[] = [];
    const firstOpen = q.columns(db).find((c) => !c.is_done);
    if (qq && firstOpen)
      out.push({
        id: "create",
        group: "Create",
        label: `New task “${s.trim()}”`,
        hint: firstOpen.name,
        icon: <Plus size={14} />,
        run: () => {
          const [op, id] = task.create({ title: s.trim(), column_id: firstOpen.id, position: -1 });
          if (mutate([op])) go("board", "all", id);
        },
      });
    out.push(...actions.filter((a) => m(a.label)));
    views
      .filter(([, l]) => m(l))
      .forEach(([v, l]) =>
        out.push({
          id: "v-" + v,
          group: "Go to",
          label: l,
          icon: <LayoutGrid size={14} />,
          run: () => go(v),
        }),
      );
    if (qq) {
      q.tasks(db)
        .filter((t) => m(t.title) || m(t.body))
        .slice(0, 6)
        .forEach((t) =>
          out.push({
            id: "t-" + t.id,
            group: "Tasks",
            label: t.title,
            icon: <SquareCheck size={14} />,
            run: () => go("board", "all", t.id),
          }),
        );
      q.categories(db)
        .filter((c) => m(c.name))
        .slice(0, 4)
        .forEach((c) =>
          out.push({
            id: "c-" + c.id,
            group: "Categories",
            label: c.name,
            hint: "board",
            icon: <Folder size={14} style={{ color: colorOf(c.color) }} />,
            run: () => go("board", c.id),
          }),
        );
      q.wikis(db)
        .filter((w) => m(w.title) || m(w.slug))
        .slice(0, 4)
        .forEach((w) =>
          out.push({
            id: "w-" + w.slug,
            group: "Wikis",
            label: w.title,
            hint: w.slug,
            icon: <BookOpen size={14} />,
            run: () => go("wikis", w.slug),
          }),
        );
      if (db.has("wiki_pages"))
        db
          .all<{ id: number; wiki_slug: string; title: string }>(
            "SELECT id, wiki_slug, title FROM wiki_pages WHERE lower(title) LIKE ? OR lower(coalesce(content,'')) LIKE ? ORDER BY (lower(title) LIKE ?) DESC LIMIT 6",
            [`%${qq}%`, `%${qq}%`, `%${qq}%`],
          )
          .forEach((p) =>
            out.push({
              id: "p-" + p.id,
              group: "Wiki pages",
              label: p.title,
              hint: p.wiki_slug,
              icon: <FileText size={14} />,
              run: () => go("wikis", p.wiki_slug, "pages", p.id),
            }),
          );
      q.learnings(db)
        .filter((r) => m(r.rule) || m(r.mistake) || m(r.correction))
        .slice(0, 6)
        .forEach((r) =>
          out.push({
            id: "r-" + r.id,
            group: "Rules",
            label: r.rule,
            hint: r.category,
            icon: <GraduationCap size={14} />,
            run: () => go("rules", r.id),
          }),
        );
    }
    return out;
  }, [s, db, actions, mutate]);

  useEffect(() => {
    setI(0);
  }, [s]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [i]);
  const run = (it?: Item) => {
    if (!it) return;
    onClose();
    it.run();
  };

  let lastGroup = "";
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-fg/30 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label="Command palette"
        className="anim-pop w-full max-w-xl overflow-hidden rounded-xl border border-line bg-panel shadow-card"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={16} className="text-muted" />
          <input
            autoFocus
            value={s}
            onChange={(e) => setS(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown")
                (e.preventDefault(), setI((x) => Math.min(items.length - 1, x + 1)));
              if (e.key === "ArrowUp") (e.preventDefault(), setI((x) => Math.max(0, x - 1)));
              if (e.key === "Enter") (e.preventDefault(), run(items[i]));
            }}
            placeholder="Search tasks, rules, wiki pages… or type to create a task"
            className="h-12 flex-1 bg-transparent text-[14px] placeholder:text-muted focus:outline-none"
          />
          <Kbd>esc</Kbd>
        </div>
        <div ref={list} role="listbox" className="scroll-thin max-h-[52vh] overflow-y-auto p-1.5">
          {items.map((it, k) => {
            const head = it.group !== lastGroup ? ((lastGroup = it.group), true) : false;
            return (
              <div key={it.id}>
                {head && (
                  <div className="px-2.5 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-muted">
                    {it.group}
                  </div>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={k === i}
                  onMouseEnter={() => setI(k)}
                  onClick={() => run(it)}
                  className={cx(
                    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px]",
                    k === i ? "bg-accent-soft text-accent" : "text-fg",
                  )}
                >
                  <span className={k === i ? "text-accent" : "text-muted"}>{it.icon}</span>
                  <span className="min-w-0 flex-1 truncate">{it.label}</span>
                  {it.hint && <span className="font-mono text-[11px] text-muted">{it.hint}</span>}
                </button>
              </div>
            );
          })}
          {!items.length && (
            <p className="px-3 py-6 text-center text-[13px] text-muted">Nothing found.</p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
