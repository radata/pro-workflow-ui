import {
  ChevronRight,
  FolderGit2,
  FolderPlus,
  Inbox,
  Layers,
  MoreHorizontal,
  Palette,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { dnd, endDrag, startDrag, type DragItem } from "../lib/dnd";
import { plural } from "../lib/format";
import { buildTree, cat, COLORS, colorOf, descendants, q, type CatNode } from "../lib/model";
import { useUI, useQ } from "../store";
import { ProjectsDialog } from "./ProjectsDialog";
import { Button, cx, Eyebrow, InlineEdit, Menu, MenuItem } from "./ui";

export const ALL = "all";
export const NONE = "none";

type Props = {
  selected: string;
  onSelect: (id: string) => void;
  /** Items directly in each category id (NONE for uncategorised). */
  counts: Record<string, number>;
  accept: "task" | "wiki" | "rule" | "command" | "project";
  onDropItem: (categoryId: string | null, item: DragItem) => void;
  noun: string;
  /** Replaces the "Drag {noun}s onto a category" hint, for lists whose items can't be dragged. */
  hint?: string;
};

const collapsedKey = "pwui.collapsed";
const loadCollapsed = () => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(collapsedKey) || "[]"));
  } catch {
    return new Set<string>();
  }
};

export function CategoryTree({
  selected,
  onSelect,
  counts,
  accept,
  onDropItem,
  noun,
  hint,
}: Props) {
  const { mutate, db } = useUI();
  const cats = useQ(q.categories);
  const projects = useQ(q.projects);
  const tree = useMemo(() => buildTree(cats), [cats]);
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null); // parent id or ALL for root
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [over, setOver] = useState<string | null>(null);

  const rolled = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of cats) {
      let n = 0;
      for (const id of descendants(cats, c.id)) n += counts[id] ?? 0;
      out[c.id] = n;
    }
    return out;
  }, [cats, counts]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const toggle = (id: string) => {
    const n = new Set(collapsed);
    n.has(id) ? n.delete(id) : n.add(id);
    setCollapsed(n);
    localStorage.setItem(collapsedKey, JSON.stringify([...n]));
  };

  const create = (name: string, parent: string | null) => {
    const siblings = cats.filter((c) => c.parent_id === parent);
    const color = Object.keys(COLORS)[cats.length % Object.keys(COLORS).length];
    const [op, id] = cat.create(
      name,
      color,
      parent,
      siblings.length ? Math.max(...siblings.map((s) => s.position)) + 1 : 0,
    );
    if (mutate([op])) {
      if (parent) {
        const n = new Set(collapsed);
        n.delete(parent);
        setCollapsed(n);
      }
      onSelect(id);
    }
    setAdding(null);
  };

  const fromProjects = () => {
    const ops = projects.map((p, i) => cat.create(p, Object.keys(COLORS)[i % 7], null, i)[0]);
    mutate(ops, [], `Created ${plural(ops.length, "category", "categories")} from your projects`);
  };

  const canDrop = (target: string | null, d: DragItem | null = dnd.current) => {
    if (!d) return false;
    if (d.type === "category")
      return target !== d.id && !(target && descendants(cats, d.id).has(target));
    return d.type === accept;
  };
  const drop = (target: string | null, e: React.DragEvent) => {
    e.preventDefault();
    setOver(null);
    let item = dnd.current;
    try {
      item = item ?? JSON.parse(e.dataTransfer.getData("application/x-pwui"));
    } catch {
      /* ignore */
    }
    endDrag();
    if (!item || !canDrop(target, item)) return;
    if (item.type === "category") {
      const siblings = cats.filter((c) => c.parent_id === target);
      mutate(
        cat.update(item.id, {
          parent_id: target,
          position: siblings.length ? Math.max(...siblings.map((s) => s.position)) + 1 : 0,
        }),
      );
    } else onDropItem(target, item);
  };
  const dropProps = (key: string, target: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canDrop(target)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (over !== key) setOver(key);
    },
    onDragLeave: () => over === key && setOver(null),
    onDrop: (e: React.DragEvent) => drop(target, e),
  });

  const row =
    "group flex h-8 w-full items-center gap-1.5 rounded-md pr-1 text-left text-[13px] transition-colors";
  const renderNode = (n: CatNode) => {
    const open = !collapsed.has(n.id);
    const active = selected === n.id;
    return (
      <li key={n.id}>
        <div
          draggable={editing !== n.id}
          onDragStart={(e) => startDrag(e, { type: "category", id: n.id })}
          onDragEnd={() => (endDrag(), setOver(null))}
          {...dropProps(n.id, n.id)}
          className={cx(
            row,
            active ? "bg-accent-soft text-accent" : "hover:bg-sunk",
            over === n.id && "ring-2 ring-accent ring-inset",
          )}
          style={{ paddingLeft: 4 + n.depth * 14 }}
        >
          <button
            type="button"
            aria-label={open ? "Collapse" : "Expand"}
            onClick={() => toggle(n.id)}
            className={cx(
              "grid size-5 shrink-0 place-items-center rounded text-muted hover:text-fg",
              !n.children.length && "invisible",
            )}
          >
            <ChevronRight size={13} className={cx("transition-transform", open && "rotate-90")} />
          </button>
          <span
            className="size-2.5 shrink-0 rounded-[3px]"
            style={{ background: colorOf(n.color) }}
          />
          {editing === n.id ? (
            <InlineEdit
              autoFocus
              value={n.name}
              className="h-6 flex-1 text-[13px]"
              onSave={(v) => (mutate(cat.update(n.id, { name: v })), setEditing(null))}
            />
          ) : (
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-left font-medium"
              onClick={() => onSelect(n.id)}
              onDoubleClick={() => setEditing(n.id)}
            >
              {n.name}
            </button>
          )}
          <span
            className={cx(
              "font-mono text-[11px] tabular-nums text-muted group-hover:hidden",
              editing === n.id && "hidden",
            )}
          >
            {rolled[n.id] || ""}
          </span>
          <div
            className={cx("hidden items-center group-hover:flex", editing === n.id && "!hidden")}
          >
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              aria-label="Add subcategory"
              title="Add subcategory"
              onClick={() => setAdding(n.id)}
            >
              <Plus size={13} />
            </Button>
            <Menu
              trigger={(t) => (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6"
                  aria-label="Category options"
                  onClick={t}
                >
                  <MoreHorizontal size={13} />
                </Button>
              )}
            >
              {(close) => (
                <>
                  <MenuItem icon={<Pencil size={13} />} onClick={() => (setEditing(n.id), close())}>
                    Rename
                  </MenuItem>
                  <div className="flex items-center gap-1.5 px-2.5 py-2">
                    <Palette size={13} className="text-muted" />
                    {Object.entries(COLORS).map(([k, c]) => (
                      <button
                        key={k}
                        type="button"
                        aria-label={k}
                        onClick={() => (mutate(cat.update(n.id, { color: k })), close())}
                        className={cx(
                          "size-4 rounded-full ring-offset-2 ring-offset-panel",
                          n.color === k && "ring-2 ring-fg",
                        )}
                        style={{ background: c }}
                      />
                    ))}
                  </div>
                  {n.parent_id && (
                    <MenuItem
                      icon={<Layers size={13} />}
                      onClick={() => (mutate(cat.update(n.id, { parent_id: null })), close())}
                    >
                      Move to top level
                    </MenuItem>
                  )}
                  <MenuItem
                    danger
                    icon={<Trash2 size={13} />}
                    onClick={() => {
                      close();
                      if (
                        confirm(
                          `Delete "${n.name}"? Its ${noun}s and subcategories move up one level.`,
                        )
                      ) {
                        mutate(cat.remove(n), [], `Deleted ${n.name}`);
                        if (active) onSelect(ALL);
                      }
                    }}
                  >
                    Delete
                  </MenuItem>
                </>
              )}
            </Menu>
          </div>
        </div>
        {adding === n.id && (
          <AddRow depth={n.depth + 1} onDone={(v) => (v ? create(v, n.id) : setAdding(null))} />
        )}
        {open && n.children.length > 0 && <ul>{n.children.map(renderNode)}</ul>}
      </li>
    );
  };

  return (
    <nav aria-label="Categories" className="flex flex-col gap-1">
      <div className="flex items-center justify-between px-1 pb-1">
        <Eyebrow>Categories</Eyebrow>
        <div className="flex">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Map projects to categories"
            title="Map projects to categories"
            onClick={() => setProjectsOpen(true)}
          >
            <FolderGit2 size={14} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="New category"
            title="New category"
            onClick={() => setAdding(ALL)}
          >
            <FolderPlus size={14} />
          </Button>
        </div>
      </div>
      {projectsOpen && <ProjectsDialog onClose={() => setProjectsOpen(false)} />}
      <button
        type="button"
        {...dropProps(ALL, null)}
        onClick={() => onSelect(ALL)}
        className={cx(
          row,
          "pl-2",
          selected === ALL ? "bg-accent-soft text-accent" : "hover:bg-sunk",
          over === ALL && "ring-2 ring-accent ring-inset",
        )}
      >
        <Layers size={14} className="shrink-0" />
        <span className="flex-1 font-medium">All {noun}s</span>
        <span className="font-mono text-[11px] text-muted">{total}</span>
      </button>
      <button
        type="button"
        {...dropProps(NONE, null)}
        onClick={() => onSelect(NONE)}
        className={cx(
          row,
          "pl-2",
          selected === NONE ? "bg-accent-soft text-accent" : "hover:bg-sunk",
          over === NONE && "ring-2 ring-accent ring-inset",
        )}
      >
        <Inbox size={14} className="shrink-0" />
        <span className="flex-1 font-medium">Uncategorized</span>
        <span className="font-mono text-[11px] text-muted">{counts[NONE] || ""}</span>
      </button>
      <div className="my-1 h-px bg-line" />
      {adding === ALL && (
        <AddRow depth={0} onDone={(v) => (v ? create(v, null) : setAdding(null))} />
      )}
      {tree.length ? (
        <ul>{tree.map(renderNode)}</ul>
      ) : (
        adding !== ALL && (
          <div className="rounded-lg border border-dashed border-line p-3 text-[12px] text-muted">
            <p className="mb-2">
              Group {noun}s by product, client or theme. Categories nest, and are shared between the
              board, wikis, rules and commands.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => setAdding(ALL)}>
                <Plus size={12} /> New category
              </Button>
              {projects.length > 0 && db.has("pwui_categories") && (
                <Button size="sm" variant="soft" onClick={fromProjects}>
                  From {plural(projects.length, "project")}
                </Button>
              )}
            </div>
          </div>
        )
      )}
      <p className="px-1 pt-2 text-[11px] leading-snug text-muted">
        {hint ?? `Drag ${noun}s onto a category.`} Drag categories onto each other to nest them.
        Items without a category of their own take their project's: map projects with the
        project button above.
      </p>
    </nav>
  );
}

function AddRow({ depth, onDone }: { depth: number; onDone: (v: string | null) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="flex h-8 items-center gap-1.5" style={{ paddingLeft: 26 + depth * 14 }}>
      <input
        autoFocus
        value={v}
        placeholder="Category name"
        onChange={(e) => setV(e.target.value)}
        onBlur={() => onDone(v.trim() || null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onDone(v.trim() || null);
          if (e.key === "Escape") onDone(null);
        }}
        className="h-7 min-w-0 flex-1 rounded-md border border-accent bg-panel px-2 text-[13px] focus:outline-none"
      />
    </div>
  );
}

export function CategoryBadge({ id, className }: { id: string | null; className?: string }) {
  const cats = useQ(q.categories);
  const c = cats.find((x) => x.id === id);
  if (!c) return null;
  return (
    <span
      className={cx(
        "inline-flex max-w-full items-center gap-1.5 truncate text-[11px] font-medium text-muted",
        className,
      )}
    >
      <span className="size-2 shrink-0 rounded-[2px]" style={{ background: colorOf(c.color) }} />
      <span className="truncate">{c.name}</span>
    </span>
  );
}

/**
 * Filter + sidebar counts for any list whose items carry a category through a link map
 * (item id -> category id). A link to a deleted category counts as uncategorised.
 */
export function useCategoryScope<T>(
  items: T[],
  idOf: (x: T) => string,
  links: Record<string, string>,
  selected: string,
) {
  const cats = useQ(q.categories);
  return useMemo(() => {
    const known = new Set(cats.map((c) => c.id));
    const catOf = (x: T) => {
      const c = links[idOf(x)];
      return c && known.has(c) ? c : null;
    };
    const counts: Record<string, number> = {};
    items.forEach((x) => {
      const k = catOf(x) ?? NONE;
      counts[k] = (counts[k] ?? 0) + 1;
    });
    const inSel = selected === ALL || selected === NONE ? null : descendants(cats, selected);
    const visible = items.filter((x) => {
      if (selected === ALL) return true;
      const c = catOf(x);
      return selected === NONE ? !c : !!c && !!inSel?.has(c);
    });
    return { counts, visible, catOf };
    // idOf is a module-level accessor at every call site, so it never changes.
  }, [items, links, cats, selected]);
}

/** <option>s for a category select, indented by depth. */
export function CategoryOptions() {
  const cats = useQ(q.categories);
  const flat = useMemo(() => {
    const walk = (ns: CatNode[]): CatNode[] => ns.flatMap((n) => [n, ...walk(n.children)]);
    return walk(buildTree(cats));
  }, [cats]);
  return (
    <>
      {flat.map((c) => (
        <option key={c.id} value={c.id}>
          {"\u00A0\u00A0\u00A0".repeat(c.depth)}
          {c.name}
        </option>
      ))}
    </>
  );
}
