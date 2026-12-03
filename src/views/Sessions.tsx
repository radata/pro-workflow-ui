import { useMemo, useState } from "react";
import { TrendChart } from "../components/Charts";
import { ALL, CategoryTree, NONE, useCategoryScope } from "../components/CategoryTree";
import { cx, Empty, Eyebrow, Panel, Pill, Select } from "../components/ui";
import { fmtD, fmtDT, parseD } from "../lib/format";
import { projectCat, q, type Session } from "../lib/model";
import { go } from "../lib/route";
import { useUI, useQ } from "../store";

/**
 * Plugin 3.4.0's session-start hook keys rows by its parent process id instead of the
 * session_id Claude Code passes on stdin, so the prompt, edit and end hooks never find the
 * row again. Such rows (all-digit ids) have real start times and projects but counters that
 * never ran: show "—", not 0, and leave them out of the per-session stats.
 */
export const untracked = (s: Session) => /^\d+$/.test(s.id);

/** A session's category is its project's, so the link key is the project name. */
const sessionProject = (s: Session) => s.project ?? "";

export function Sessions({ parts }: { parts: string[] }) {
  const { db, mutate } = useUI();
  // #sessions/in/<category> filters by board category.
  const selected = parts[0] === "in" ? parts[1] || ALL : ALL;
  const all = useQ(q.sessions);
  const cats = useQ(q.categories);
  const links = useQ(q.projectCats);
  const { counts, visible, catOf } = useCategoryScope(all, sessionProject, links, selected);
  const [proj, setProj] = useState("");

  /** Projects in the current category, with their session counts, busiest first. */
  const projs = useMemo(() => {
    const n = new Map<string, number>();
    visible.forEach((s) => s.project && n.set(s.project, (n.get(s.project) ?? 0) + 1));
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [visible]);
  // A project picked under another category is ignored rather than showing an empty page.
  const activeProj = projs.some(([p]) => p === proj) ? proj : "";
  const rows = useMemo(
    () => visible.filter((s) => !activeProj || s.project === activeProj),
    [visible, activeProj],
  );
  // Only sessions whose counters actually ran feed the chart and the per-session stats.
  const tracked = useMemo(() => rows.filter((s) => !untracked(s)), [rows]);
  const totals = tracked.reduce(
    (a, s) => ({
      p: a.p + (s.prompts_count || 0),
      e: a.e + (s.edit_count || 0),
      c: a.c + (s.corrections_count || 0),
    }),
    { p: 0, e: 0, c: 0 },
  );
  const dur = (a: string, b: string | null) => {
    const x = parseD(a),
      y = parseD(b);
    if (!x || !y) return "—";
    const m = Math.round((+y - +x) / 6e4);
    return m < 60 ? `${m} min` : `${(m / 60).toFixed(1)} h`;
  };
  const assign = (project: string, catId: string | null) =>
    mutate(
      projectCat(project, catId),
      [],
      `${project} → ${cats.find((c) => c.id === catId)?.name ?? "Uncategorized"}`,
    );

  if (!db.has("sessions")) return <Empty>No sessions table in this file.</Empty>;
  return (
    <div className="grid gap-6 lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="scroll-thin lg:sticky lg:top-[116px] lg:max-h-[calc(100vh-140px)] lg:overflow-y-auto">
        <CategoryTree
          noun="session"
          hint="A session takes its project's category."
          accept="project"
          selected={selected}
          onSelect={(id) => go("sessions", "in", id)}
          counts={counts}
          onDropItem={(catId, item) => assign(item.id, catId)}
        />
      </aside>

      <section className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-[70ch]">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              Sessions
            </p>
            <h1 className="font-read text-[28px] font-semibold leading-tight">
              {selected === ALL
                ? "Every Claude Code session"
                : selected === NONE
                  ? "Uncategorized"
                  : (cats.find((c) => c.id === selected)?.name ?? "Sessions")}
            </h1>
            <p className="mt-1 text-[13px] text-muted">
              Written by the session hooks. A falling corrections line means your rules are doing
              their job.
            </p>
          </div>
          <Select
            value={activeProj}
            onChange={(e) => setProj(e.target.value)}
            className="w-auto"
            aria-label="Project"
          >
            <option value="">All projects</option>
            {projs.map(([p]) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel>
            <Eyebrow className="mb-3">Corrections per session</Eyebrow>
            {tracked.length ? (
              <TrendChart
                pts={tracked
                  .slice(-60)
                  .map((s) => ({ v: s.corrections_count || 0, label: fmtD(s.started_at) }))}
              />
            ) : (
              <p className="py-8 text-center text-[13px] text-muted">
                None of these sessions were tracked: the plugin's session hooks lost them (see
                "—" below). New sessions show here once the hooks are fixed.
              </p>
            )}
          </Panel>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
            {[
              ["sessions", rows.length],
              ["tracked", tracked.length],
              ["prompts", tracked.length ? totals.p : "—"],
              ["edits", tracked.length ? totals.e : "—"],
              [
                "prompts / session",
                tracked.length ? (totals.p / tracked.length).toFixed(1) : "—",
              ],
              [
                "corrections / 10 prompts",
                totals.p ? ((totals.c / totals.p) * 10).toFixed(2) : "—",
              ],
            ].map(([l, v]) => (
              <div key={l} className="bg-panel px-4 py-3">
                <div className="font-mono text-[22px] tabular-nums">{v}</div>
                <div className="text-[12px] text-muted">{l}</div>
              </div>
            ))}
          </div>
        </div>

        {rows.length ? (
          <div className="overflow-x-auto rounded-xl border border-line bg-panel">
            <table className="w-full text-[13px]">
              <thead className="bg-sunk text-left text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  {["Started", "Project", "Length", "Prompts", "Edits", "Corrections"].map(
                    (h, i) => (
                      <th key={h} className={cx("px-4 py-2 font-semibold", i > 1 && "text-right")}>
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[...rows].reverse().map((s) =>
                  untracked(s) ? (
                    <tr
                      key={s.id}
                      className="hover:bg-sunk/40"
                      title="Not tracked: the plugin's hooks never found this session again, so its counts were never recorded"
                    >
                      <td className="px-4 py-2 whitespace-nowrap">{fmtDT(s.started_at)}</td>
                      <td className="px-4 py-2">
                        {s.project || <span className="text-muted">—</span>}
                        {selected === ALL && catOf(s) && (
                          <span className="ml-2 text-[11px] text-muted">
                            {cats.find((c) => c.id === catOf(s))?.name}
                          </span>
                        )}
                      </td>
                      {[0, 1, 2, 3].map((i) => (
                        <td key={i} className="px-4 py-2 text-right text-muted">
                          —
                        </td>
                      ))}
                    </tr>
                  ) : (
                  <tr key={s.id} className="hover:bg-sunk/40">
                    <td className="px-4 py-2 whitespace-nowrap">{fmtDT(s.started_at)}</td>
                    <td className="px-4 py-2">
                      {s.project || <span className="text-muted">—</span>}
                      {selected === ALL && catOf(s) && (
                        <span className="ml-2 text-[11px] text-muted">
                          {cats.find((c) => c.id === catOf(s))?.name}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums">
                      {dur(s.started_at, s.ended_at)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums">
                      {s.prompts_count || 0}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums">
                      {s.edit_count || 0}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {s.corrections_count ? (
                        <Pill tone={s.corrections_count >= 4 ? "bad" : undefined}>
                          {s.corrections_count}
                        </Pill>
                      ) : (
                        <span className="text-muted">0</span>
                      )}
                    </td>
                  </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>
            {all.length ? "No sessions in this category." : "No sessions recorded yet."}
          </Empty>
        )}
      </section>
    </div>
  );
}
