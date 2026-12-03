import { useMemo, useState } from "react";
import type { Op } from "../lib/db";
import { projectCat, q, type Category } from "../lib/model";
import { useUI, useQ } from "../store";
import { CategoryOptions } from "./CategoryTree";
import { Button, cx, Input, Modal, Select } from "./ui";

type Usage = { rules: number; sessions: number; tasks: number; wikis: number };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * A suggested category for an unmapped project: first from where its tasks and wikis are
 * already filed, else from the name (formapp_flow -> Formapp, wapi-api -> WAPI).
 */
function suggest(
  project: string,
  cats: Category[],
  filed: Map<string, Map<string, number>>,
): string | null {
  const votes = filed.get(project);
  if (votes?.size) return [...votes].sort((a, b) => b[1] - a[1])[0][0];
  const p = norm(project);
  let best: { id: string; score: number } | null = null;
  for (const c of cats) {
    const n = norm(c.name);
    if (n.length < 3) continue;
    const score = p.startsWith(n) ? 1000 + n.length : p.includes(n) ? n.length : 0;
    if (score && (!best || score > best.score)) best = { id: c.id, score };
  }
  return best?.id ?? null;
}

/** Map every project to a category in one place. Rules, sessions, tasks and wikis follow it. */
export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const { mutate } = useUI();
  const cats = useQ(q.categories);
  const map = useQ(q.projectCats);
  const projects = useQ(q.projects);
  const tasks = useQ(q.tasks);
  const wcat = useQ(q.wikiCats);
  const wproj = useQ(q.wikiProjects);
  const usage = useQ((d) => {
    const u: Record<string, Usage> = {};
    const add = (sql: string, k: keyof Usage) =>
      d
        .all<{ p: string; n: number }>(sql)
        .forEach(
          (r) => ((u[r.p] ??= { rules: 0, sessions: 0, tasks: 0, wikis: 0 })[k] = r.n),
        );
    if (d.has("learnings"))
      add("SELECT project p, count(*) n FROM learnings WHERE project<>'' GROUP BY 1", "rules");
    if (d.has("sessions"))
      add("SELECT project p, count(*) n FROM sessions WHERE project<>'' GROUP BY 1", "sessions");
    if (d.has("pwui_tasks"))
      add("SELECT project p, count(*) n FROM pwui_tasks WHERE project<>'' GROUP BY 1", "tasks");
    if (d.has("pwui_wiki_projects"))
      add("SELECT project p, count(*) n FROM pwui_wiki_projects GROUP BY 1", "wikis");
    return u;
  });
  const [filter, setFilter] = useState("");
  const [unmappedOnly, setUnmappedOnly] = useState(false);

  const known = useMemo(() => new Set(cats.map((c) => c.id)), [cats]);
  const mapped = (p: string) => (map[p] && known.has(map[p]) ? map[p] : "");

  /** project -> category -> how many of its tasks/wikis are filed there. */
  const filed = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    const vote = (p: string | null | undefined, c: string | null | undefined) => {
      if (!p || !c || !known.has(c)) return;
      const v = m.get(p) ?? new Map<string, number>();
      v.set(c, (v.get(c) ?? 0) + 1);
      m.set(p, v);
    };
    tasks.forEach((t) => vote(t.project, t.category_id));
    Object.entries(wproj).forEach(([slug, p]) => vote(p, wcat[slug]));
    return m;
  }, [tasks, wproj, wcat, known]);

  const rows = useMemo(() => {
    const total = (p: string) => {
      const u = usage[p];
      return u ? u.rules + u.sessions + u.tasks + u.wikis : 0;
    };
    const f = filter.toLowerCase().trim();
    return projects
      .filter((p) => (!f || p.toLowerCase().includes(f)) && (!unmappedOnly || !mapped(p)))
      .map((p) => ({ p, u: usage[p], total: total(p), hint: mapped(p) ? null : suggest(p, cats, filed) }))
      .sort((a, b) => b.total - a.total || a.p.localeCompare(b.p));
    // mapped reads map/known, both listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, usage, filter, unmappedOnly, map, known, cats, filed]);

  const name = (id: string) => cats.find((c) => c.id === id)?.name ?? "";
  const hinted = rows.filter((r) => r.hint);
  const set = (p: string, c: string | null) =>
    mutate(projectCat(p, c), [], `${p} → ${c ? name(c) : "Uncategorized"}`);

  return (
    <Modal
      wide
      title="Projects → categories"
      onClose={onClose}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-[12px] text-muted">
            {Object.keys(map).length} of {projects.length} projects mapped
          </span>
          <div className="flex gap-2">
            <Button
              disabled={!hinted.length}
              onClick={() =>
                mutate(
                  hinted.flatMap((r): Op[] => projectCat(r.p, r.hint)),
                  [],
                  `Mapped ${hinted.length} project(s)`,
                )
              }
            >
              Apply {hinted.length} suggestion{hinted.length === 1 ? "" : "s"}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      }
    >
      <p className="mb-3 text-[13px] text-muted">
        Rules, sessions, tasks and wikis take their project's category, unless one is set on the
        item itself.
      </p>
      <div className="mb-3 flex items-center gap-3">
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter projects"
          aria-label="Filter projects"
          className="flex-1"
        />
        <label className="flex items-center gap-1.5 text-[13px] whitespace-nowrap">
          <input
            type="checkbox"
            checked={unmappedOnly}
            onChange={(e) => setUnmappedOnly(e.target.checked)}
          />
          Unmapped only
        </label>
      </div>
      <table className="w-full text-[13px]">
        <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
          <tr>
            <th className="py-1.5 font-semibold">Project</th>
            <th className="py-1.5 text-right font-semibold" title="rules · sessions · tasks · wikis">
              Used by
            </th>
            <th className="py-1.5 pl-3 font-semibold">Category</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(({ p, u, hint }) => (
            <tr key={p}>
              <td className="py-1.5 pr-2 font-medium break-all">{p}</td>
              <td className="py-1.5 text-right font-mono text-[11px] whitespace-nowrap text-muted">
                {u
                  ? [
                      u.rules && `${u.rules} rules`,
                      u.sessions && `${u.sessions} sess`,
                      u.tasks && `${u.tasks} tasks`,
                      u.wikis && `${u.wikis} wikis`,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "—"}
              </td>
              <td className="py-1.5 pl-3">
                <div className="flex items-center gap-2">
                  <Select
                    value={mapped(p)}
                    onChange={(e) => set(p, e.target.value || null)}
                    className={cx("h-7 w-44 text-xs", !mapped(p) && "text-muted")}
                    aria-label={`Category for ${p}`}
                  >
                    <option value="">Uncategorized</option>
                    <CategoryOptions />
                  </Select>
                  {hint && (
                    <button
                      type="button"
                      onClick={() => set(p, hint)}
                      className="text-[12px] whitespace-nowrap text-accent hover:underline"
                      title="Suggested from where its tasks and wikis are filed, or from the name"
                    >
                      → {name(hint)}?
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}
