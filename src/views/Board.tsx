import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ChevronsLeft,
  Flag,
  GraduationCap,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  CircleCheck,
  Gauge,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { ALL, CategoryBadge, CategoryTree, NONE } from "../components/CategoryTree";
import { Button, cx, InlineEdit, Input, Menu, MenuItem, Pill, Select } from "../components/ui";
import { endDrag, startDrag, dnd } from "../lib/dnd";
import { ago, checklist, fmtShort, parseD } from "../lib/format";
import { col, descendants, effectiveCat, q, task, type Column, type Task } from "../lib/model";
import { go } from "../lib/route";
import { useUI, useQ } from "../store";
import { TaskDrawer } from "./TaskDrawer";

export function Board({ parts }: { parts: string[] }) {
  const { mutate, toast } = useUI();
  const selected = parts[0] || ALL;
  const openId = parts[1];
  const cats = useQ(q.categories);
  const columns = useQ(q.columns);
  const tasks = useQ(q.tasks);
  const projects = useQ(q.projects);
  const wikis = useQ(q.wikis);
  const [search, setSearch] = useState("");
  const [project, setProject] = useState("");
  const [prio, setPrio] = useState(-1);

  const projectCats = useQ(q.projectCats);
  /** A task's category is its own, else its project's; links to deleted categories count as none. */
  const catOf = useMemo(() => {
    const known = new Set(cats.map((c) => c.id));
    return (t: Task) => {
      const c = effectiveCat(t.category_id, t.project, projectCats);
      return c && known.has(c) ? c : null;
    };
  }, [cats, projectCats]);
  const inCat = useMemo(
    () => (selected === ALL || selected === NONE ? null : descendants(cats, selected)),
    [cats, selected],
  );
  const visible = useMemo(() => {
    const s = search.toLowerCase().trim();
    return tasks.filter(
      (t) =>
        (selected === ALL ||
          (selected === NONE ? !catOf(t) : !!catOf(t) && !!inCat?.has(catOf(t)!))) &&
        (!project || t.project === project) &&
        (prio < 0 || t.priority >= prio) &&
        (!s || [t.title, t.body, t.project, t.wiki_slug].join(" ").toLowerCase().includes(s)),
    );
  }, [tasks, selected, inCat, search, project, prio, catOf]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    tasks.forEach((t) => {
      const k = catOf(t) ?? NONE;
      c[k] = (c[k] ?? 0) + 1;
    });
    return c;
  }, [tasks, catOf]);

  const select = (id: string) => go("board", id);
  const open = (id: string | null) => go("board", selected, id);
  const orphan = visible.filter((t) => !columns.some((c) => c.id === t.column_id));
  const catName = cats.find((c) => c.id === selected)?.name;

  const addColumn = () => {
    const name = prompt("Column name");
    if (name?.trim()) mutate(col.create(name.trim(), (columns.at(-1)?.position ?? 0) + 1));
  };

  /** Re-number the target column so the dropped task lands exactly where the line was shown. */
  const dropTask = (taskId: string, column: Column, beforeId: string | null) => {
    const t = tasks.find((x) => x.id === taskId);
    if (!t) return;
    const rest = tasks.filter((x) => x.column_id === column.id && x.id !== taskId);
    const at = beforeId ? rest.findIndex((x) => x.id === beforeId) : rest.length;
    rest.splice(at < 0 ? rest.length : at, 0, t);
    mutate(
      rest.flatMap((x, i) =>
        x.id === taskId
          ? task.move(x.id, column, i)
          : x.position !== i
            ? task.reorder(x.id, i)
            : [],
      ),
    );
    if (column.is_done && t.column_id !== column.id) toast(`Done: ${t.title}`, "good");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-[116px] lg:max-h-[calc(100vh-140px)] lg:overflow-y-auto scroll-thin">
        <CategoryTree
          noun="task"
          accept="task"
          selected={selected}
          onSelect={select}
          counts={counts}
          onDropItem={(catId, item) => {
            const t = tasks.find((x) => x.id === item.id);
            if (t && t.category_id !== catId)
              mutate(
                task.update(item.id, { category_id: catId }),
                [],
                `Moved to ${cats.find((c) => c.id === catId)?.name ?? "Uncategorized"}`,
              );
          }}
        />
      </aside>

      <section className="min-w-0">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Board</p>
            <h1 className="font-read text-[28px] font-semibold leading-tight">
              {selected === ALL
                ? "Everything"
                : selected === NONE
                  ? "Uncategorized"
                  : (catName ?? "Board")}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter tasks"
                className="w-48 pl-8"
                aria-label="Filter tasks"
              />
            </div>
            <Select
              value={project}
              onChange={(e) => setProject(e.target.value)}
              className="w-auto"
              aria-label="Project"
            >
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </Select>
            <Select
              value={prio}
              onChange={(e) => setPrio(+e.target.value)}
              className="w-auto"
              aria-label="Priority"
            >
              <option value={-1}>Any priority</option>
              <option value={2}>High and up</option>
              <option value={3}>Urgent only</option>
            </Select>
          </div>
        </div>

        {/* Bleed to the viewport's right edge so columns aren't cut off at main's 1400px max-width. */}
        <div className="scroll-thin -ml-1 -mr-4 flex items-start gap-3 overflow-x-auto pb-4 pl-1 pr-4 sm:-mr-[max(1.5rem,calc((100vw_-_1400px)/2_+_1.5rem))] sm:pr-6">
          {columns.map((c, i) => (
            <BoardColumn
              key={c.id}
              column={c}
              tasks={visible.filter((t) => t.column_id === c.id)}
              allInColumn={tasks.filter((t) => t.column_id === c.id).length}
              first={i === 0}
              last={i === columns.length - 1}
              columns={columns}
              onOpen={open}
              onDrop={dropTask}
              defaults={{
                category_id: selected === ALL || selected === NONE ? null : selected,
                project: project || null,
              }}
              wikiTitle={(s) => wikis.find((w) => w.slug === s)?.title ?? s}
            />
          ))}
          <button
            type="button"
            onClick={addColumn}
            className="flex h-11 w-[200px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-[13px] font-medium text-muted hover:border-accent hover:text-accent"
          >
            <Plus size={14} /> Add column
          </button>
        </div>
        {orphan.length > 0 && (
          <p className="text-[12px] text-muted">
            {orphan.length} task(s) have no column.{" "}
            <button
              type="button"
              className="text-accent underline"
              onClick={() =>
                columns[0] && mutate(orphan.flatMap((t) => task.move(t.id, columns[0], 0)))
              }
            >
              Move them to {columns[0]?.name}
            </button>
          </p>
        )}
      </section>
      {openId && tasks.some((t) => t.id === openId) && (
        <TaskDrawer id={openId} onClose={() => open(null)} />
      )}
    </div>
  );
}

/** Collapsed column ids. Per device (browser storage), like the category tree's collapsed state. */
const collapsedColsKey = "pwui.collapsedColumns";
const loadCollapsedCols = () => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(collapsedColsKey) || "[]"));
  } catch {
    return new Set<string>();
  }
};
const saveCollapsedCols = (s: Set<string>) => {
  try {
    localStorage.setItem(collapsedColsKey, JSON.stringify([...s]));
  } catch {
    /* private mode: collapse still works for this visit */
  }
};

function BoardColumn({
  column: c,
  tasks,
  allInColumn,
  first,
  last,
  columns,
  onOpen,
  onDrop,
  defaults,
  wikiTitle,
}: {
  column: Column;
  tasks: Task[];
  allInColumn: number;
  first: boolean;
  last: boolean;
  columns: Column[];
  onOpen: (id: string) => void;
  onDrop: (taskId: string, column: Column, beforeId: string | null) => void;
  defaults: Partial<Task>;
  wikiTitle: (slug: string) => string;
}) {
  const { mutate } = useUI();
  const [before, setBefore] = useState<string | null | undefined>(undefined); // undefined = no indicator, null = end
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [collapsed, setCollapsed] = useState(() => loadCollapsedCols().has(c.id));
  const listRef = useRef<HTMLDivElement>(null);
  const over = c.wip_limit != null && allInColumn > c.wip_limit;
  // Badge shows what the current filter shows; the WIP limit still applies to the whole column.
  const shown = tasks.length;
  const filtered = shown !== allInColumn;
  const countTitle =
    [
      filtered ? `${shown} of ${allInColumn} task(s) match the current filter` : null,
      c.wip_limit != null ? `Work-in-progress limit ${c.wip_limit}` : null,
    ]
      .filter(Boolean)
      .join(" · ") || undefined;
  const toggleCollapsed = () => {
    const s = loadCollapsedCols();
    if (collapsed) s.delete(c.id);
    else s.add(c.id);
    saveCollapsedCols(s);
    setCollapsed(!collapsed);
  };

  /** The card the dragged task would land in front of (null = end of column). */
  const insertBefore = (y: number) => {
    const cards = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-task]") ?? [])].filter(
      (el) => el.dataset.task !== dnd.current?.id,
    );
    const next = cards.find((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return next?.dataset.task ?? null;
  };
  const onDragOver = (e: React.DragEvent) => {
    if (dnd.current?.type !== "task") return;
    e.preventDefault();
    const id = insertBefore(e.clientY);
    if (id !== before) setBefore(id);
  };
  const swapWith = (dir: -1 | 1) => {
    const i = columns.findIndex((x) => x.id === c.id);
    const o = columns[i + dir];
    if (!o) return;
    mutate([
      ...col.update(c.id, { position: o.position }),
      ...col.update(o.id, { position: c.position === o.position ? o.position - dir : c.position }),
    ]);
  };

  // Shared by the full column and the collapsed strip (which has no cards, so drops land at the end).
  const dropHandlers = {
    onDragOver,
    onDragLeave: (e: React.DragEvent) =>
      !e.currentTarget.contains(e.relatedTarget as Node) && setBefore(undefined),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const item = dnd.current;
      const b = item?.type === "task" ? insertBefore(e.clientY) : undefined;
      endDrag();
      setBefore(undefined);
      if (item?.type === "task" && b !== undefined) onDrop(item.id, c, b);
    },
  };

  if (collapsed)
    return (
      <button
        type="button"
        {...dropHandlers}
        onClick={toggleCollapsed}
        title={`Expand ${c.name}`}
        aria-label={`Expand ${c.name}, ${shown} task(s)`}
        aria-expanded={false}
        className={cx(
          "flex min-h-40 w-10 shrink-0 flex-col items-center gap-2 self-stretch rounded-xl border bg-sunk/60 py-3 transition-colors hover:bg-sunk",
          before !== undefined ? "border-accent" : "border-transparent",
        )}
      >
        {c.is_done ? (
          <CircleCheck size={14} className="text-good" />
        ) : (
          <span className="size-2 rounded-full bg-accent/70" />
        )}
        <span
          className={cx(
            "font-mono text-[11px] tabular-nums",
            over ? "font-semibold text-bad" : "text-muted",
          )}
          title={countTitle}
        >
          {shown}
        </span>
        <span className="text-[13px] font-semibold whitespace-nowrap [writing-mode:vertical-rl]">
          {c.name}
        </span>
      </button>
    );

  return (
    <div
      className={cx(
        "flex w-[288px] shrink-0 flex-col rounded-xl border bg-sunk/60 transition-colors",
        before !== undefined ? "border-accent" : "border-transparent",
      )}
      {...dropHandlers}
    >
      <header className="flex items-center gap-2 px-3 pt-3 pb-2">
        {c.is_done ? (
          <CircleCheck size={14} className="text-good" />
        ) : (
          <span className="size-2 rounded-full bg-accent/70" />
        )}
        {renaming ? (
          <InlineEdit
            autoFocus
            value={c.name}
            className="h-6 flex-1 font-semibold"
            onSave={(v) => (mutate(col.update(c.id, { name: v })), setRenaming(false))}
          />
        ) : (
          <h2
            className="flex-1 truncate text-[13px] font-semibold"
            onDoubleClick={() => setRenaming(true)}
          >
            {c.name}
          </h2>
        )}
        <span
          className={cx(
            "font-mono text-[11px] tabular-nums",
            over ? "font-semibold text-bad" : "text-muted",
          )}
          title={countTitle}
        >
          {shown}
          {c.wip_limit != null &&
            (filtered ? ` · ${allInColumn}/${c.wip_limit}` : `/${c.wip_limit}`)}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="size-6"
          aria-label={`Collapse ${c.name}`}
          title="Collapse column"
          onClick={toggleCollapsed}
        >
          <ChevronsLeft size={14} />
        </Button>
        <Menu
          trigger={(t) => (
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              aria-label={`${c.name} options`}
              onClick={t}
            >
              <MoreHorizontal size={14} />
            </Button>
          )}
        >
          {(close) => (
            <>
              <MenuItem icon={<Pencil size={13} />} onClick={() => (setRenaming(true), close())}>
                Rename
              </MenuItem>
              <MenuItem
                icon={<Gauge size={13} />}
                onClick={() => {
                  close();
                  const v = prompt(
                    "Work-in-progress limit (empty for none)",
                    c.wip_limit?.toString() ?? "",
                  );
                  if (v === null) return;
                  mutate(
                    col.update(c.id, {
                      wip_limit: v.trim() ? Math.max(0, parseInt(v) || 0) : null,
                    }),
                  );
                }}
              >
                WIP limit…
              </MenuItem>
              <MenuItem
                icon={<CircleCheck size={13} />}
                onClick={() => (mutate(col.update(c.id, { is_done: c.is_done ? 0 : 1 })), close())}
              >
                {c.is_done ? "Unmark as done column" : "Mark as done column"}
              </MenuItem>
              {!first && (
                <MenuItem icon={<ArrowLeft size={13} />} onClick={() => (swapWith(-1), close())}>
                  Move left
                </MenuItem>
              )}
              {!last && (
                <MenuItem icon={<ArrowRight size={13} />} onClick={() => (swapWith(1), close())}>
                  Move right
                </MenuItem>
              )}
              <MenuItem
                danger
                icon={<Trash2 size={13} />}
                onClick={() => {
                  close();
                  const to = columns.find((x) => x.id !== c.id);
                  if (
                    confirm(
                      `Delete column "${c.name}"?${allInColumn ? ` Its ${allInColumn} task(s) move to ${to?.name ?? "no column"}.` : ""}`,
                    )
                  )
                    mutate(col.remove(c.id, to?.id ?? null));
                }}
              >
                Delete column
              </MenuItem>
            </>
          )}
        </Menu>
      </header>

      <div ref={listRef} className="flex min-h-10 flex-col gap-2 px-2 pb-2">
        {tasks.map((t) => (
          <div key={t.id}>
            {before === t.id && <DropLine />}
            <Card t={t} done={!!c.is_done} onOpen={() => onOpen(t.id)} wikiTitle={wikiTitle} />
          </div>
        ))}
        {before === null && <DropLine />}
        {adding ? (
          <QuickAdd
            onAdd={(title) =>
              mutate([
                task.create({ ...defaults, title, column_id: c.id, position: allInColumn + 1 })[0],
              ])
            }
            onClose={() => setAdding(false)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted hover:bg-panel hover:text-fg"
          >
            <Plus size={14} /> Add task
          </button>
        )}
      </div>
    </div>
  );
}

const DropLine = () => <div className="mb-2 h-0.5 rounded-full bg-accent" />;

const prioStyle = ["", "", "text-ochre", "text-bad"];
function Card({
  t,
  done,
  onOpen,
  wikiTitle,
}: {
  t: Task;
  done: boolean;
  onOpen: () => void;
  wikiTitle: (s: string) => string;
}) {
  const cl = checklist(t.body);
  const catId = effectiveCat(t.category_id, t.project, useQ(q.projectCats));
  const due = parseD(t.due_at ? t.due_at + "T23:59:59" : null);
  const overdue = due && !done && +due < Date.now();
  const soon = due && !done && !overdue && +due - Date.now() < 3 * 864e5;
  const [dragging, setDragging] = useState(false);
  return (
    <article
      data-task={t.id}
      draggable
      onDragStart={(e) => (startDrag(e, { type: "task", id: t.id }), setDragging(true))}
      onDragEnd={() => (endDrag(), setDragging(false))}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())}
      tabIndex={0}
      role="button"
      aria-label={t.title}
      className={cx(
        "group cursor-grab rounded-lg border border-line bg-panel p-3 shadow-[0_1px_0_rgb(0_0_0/0.03)] transition hover:border-accent/60 hover:shadow-card active:cursor-grabbing",
        dragging && "opacity-40",
      )}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        {catId ? <CategoryBadge id={catId} /> : <span />}
        {t.priority >= 2 && (
          <Flag
            size={12}
            className={cx("shrink-0", prioStyle[t.priority])}
            fill="currentColor"
            aria-label={t.priority === 3 ? "Urgent" : "High priority"}
          />
        )}
      </div>
      <p
        className={cx(
          "text-[13.5px] font-medium leading-snug",
          done && "text-muted line-through decoration-line",
        )}
      >
        {t.title}
      </p>
      {(cl.total > 0 ||
        due ||
        t.wiki_slug ||
        t.learning_id ||
        t.project ||
        (done && t.completed_at)) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted">
          {cl.total > 0 && (
            <span
              className={cx(
                "inline-flex items-center gap-1 font-mono",
                cl.done === cl.total && "text-good",
              )}
            >
              <CheckSquare size={12} />
              {cl.done}/{cl.total}
            </span>
          )}
          {due && !done && (
            <span
              className={cx(
                "inline-flex items-center gap-1",
                overdue && "font-semibold text-bad",
                soon && "text-ochre",
              )}
            >
              <CalendarDays size={12} />
              {fmtShort(t.due_at)}
            </span>
          )}
          {t.wiki_slug && (
            <span
              className="inline-flex max-w-[140px] items-center gap-1 truncate"
              title={`Wiki: ${wikiTitle(t.wiki_slug)}`}
            >
              <BookOpen size={12} className="shrink-0" />
              <span className="truncate">{wikiTitle(t.wiki_slug)}</span>
            </span>
          )}
          {t.learning_id && (
            <span className="inline-flex items-center gap-1 font-mono" title="Linked rule">
              <GraduationCap size={12} />#{t.learning_id}
            </span>
          )}
          {t.project && <Pill className="ml-auto">{t.project}</Pill>}
          {done && t.completed_at && <span className="ml-auto">done {ago(t.completed_at)}</span>}
        </div>
      )}
    </article>
  );
}

function QuickAdd({ onAdd, onClose }: { onAdd: (title: string) => void; onClose: () => void }) {
  const [v, setV] = useState("");
  return (
    <div className="rounded-lg border border-accent bg-panel p-2 shadow-card">
      <textarea
        autoFocus
        rows={2}
        value={v}
        placeholder="What needs doing? Enter to add, Esc to stop"
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          if (v.trim()) onAdd(v.trim());
          onClose();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (v.trim()) onAdd(v.trim());
            setV("");
          }
          if (e.key === "Escape") {
            setV("");
            onClose();
          }
        }}
        className="w-full resize-none bg-transparent text-[13.5px] leading-snug placeholder:text-muted/70 focus:outline-none"
      />
    </div>
  );
}
