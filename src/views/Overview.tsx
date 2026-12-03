import { ArrowRight, CalendarDays, Flag } from "lucide-react";
import { useMemo } from "react";
import { BarChart, TrendChart, weekly } from "../components/Charts";
import { CategoryBadge } from "../components/CategoryTree";
import { Button, cx, Empty, Eyebrow, Panel, Pill } from "../components/ui";
import { ago, fmtD, fmtShort, parseD } from "../lib/format";
import { q } from "../lib/model";
import { go } from "../lib/route";
import { useUI, useQ } from "../store";
import { untracked } from "./Sessions";

export function Overview() {
  const { db } = useUI();
  const L = useQ(q.learnings);
  const S = useQ(q.sessions);
  const tasks = useQ(q.tasks);
  const columns = useQ(q.columns);
  const wikis = useQ((d) =>
    d.has("wikis")
      ? d.all<{ slug: string; title: string; updated_at: string; pages: number }>(
          "SELECT w.slug,w.title,w.updated_at,(SELECT count(*) FROM wiki_pages p WHERE p.wiki_slug=w.slug) pages FROM wikis w ORDER BY w.updated_at DESC LIMIT 4",
        )
      : [],
  );
  const pages = useQ((d) => d.count("wiki_pages"));

  // Rows the plugin's hooks lost (see Sessions) have counters that never ran; plotting them as 0 lies.
  const tracked = useMemo(() => S.filter((s) => !untracked(s)), [S]);
  const pts = tracked.slice(-40).map((s) => ({ v: s.corrections_count || 0, label: fmtD(s.started_at) }));
  const verdict = useMemo(() => {
    if (pts.length < 10) return null;
    const av = (a: typeof pts) => a.reduce((x, y) => x + y.v, 0) / a.length;
    const a = av(pts.slice(0, 5)),
      b = av(pts.slice(-5));
    if (b < a * 0.75)
      return (
        <>
          Corrections per session dropped from about <b>{a.toFixed(1)}</b> to <b>{b.toFixed(1)}</b>.
          The rules are sticking.
        </>
      );
    if (b > a * 1.25)
      return (
        <>
          Corrections went up from about <b>{a.toFixed(1)}</b> to <b>{b.toFixed(1)}</b> per session.
          New projects or stale rules are a common cause.
        </>
      );
    return (
      <>
        Corrections are steady at about <b>{b.toFixed(1)}</b> per session.
      </>
    );
  }, [pts]);

  const catArr = useMemo(() => {
    const c: Record<string, number> = {};
    L.forEach((r) => (c[r.category] = (c[r.category] || 0) + 1));
    return Object.entries(c)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [L]);
  const cmax = Math.max(1, ...catArr.map((c) => c[1]));
  // Plugin 3.4.0 defines incrementTimesApplied but no hook calls it, so times_applied stays 0.
  // Until something records usage, show the newest rules instead of a list of "0×".
  const usageTracked = L.some((r) => (r.times_applied || 0) > 0);
  const top = useMemo(
    () =>
      usageTracked
        ? [...L].sort((a, b) => (b.times_applied || 0) - (a.times_applied || 0)).slice(0, 5)
        : [...L].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")).slice(0, 5),
    [L, usageTracked],
  );

  const doneIds = new Set(columns.filter((c) => c.is_done).map((c) => c.id));
  const open = tasks.filter((t) => !doneIds.has(t.column_id ?? ""));
  const doneWeek = tasks.filter(
    (t) => t.completed_at && Date.now() - +(parseD(t.completed_at) ?? 0) < 7 * 864e5,
  ).length;
  const focus = [...open]
    .filter((t) => t.priority >= 2 || t.due_at)
    .sort(
      (a, b) => (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999") || b.priority - a.priority,
    )
    .slice(0, 5);

  const stats: [string, number | string, () => void][] = [
    ["rules learned", L.length, () => go("rules")],
    ["open tasks", open.length, () => go("board")],
    ["done this week", doneWeek, () => go("board")],
    ["wikis", db.count("wikis"), () => go("wikis")],
    ["wiki pages", pages, () => go("wikis")],
    ["sessions logged", S.length, () => go("sessions")],
  ];

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-[68ch] font-read text-[19px] leading-normal">
        Everything Pro Workflow remembers lives in one file. <b>Rules</b> are corrections you
        approved; Claude loads them at the start of every session. <b>Wikis</b> are research
        notebooks pulled into a prompt when you mention their topic. The <b>board</b> is your own
        plan on top of both.
      </p>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(([l, v, on]) => (
          <button
            key={l}
            type="button"
            onClick={on}
            className="group bg-panel px-4 py-3.5 text-left hover:bg-accent-soft/50"
          >
            <div className="font-mono text-[26px] leading-tight tabular-nums">{v}</div>
            <div className="text-[12px] text-muted group-hover:text-accent">{l}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel>
          <Eyebrow className="mb-1">Is it learning?</Eyebrow>
          <p className="mb-3 text-[13px] text-muted">
            Corrections per session. Dots are sessions; the line is a 5-session average.
          </p>
          {tracked.length ? (
            <TrendChart pts={pts} />
          ) : (
            <Empty>
              {S.length
                ? "None of the logged sessions were tracked: the plugin's hooks lost their counters. New sessions show here."
                : "No sessions recorded yet."}
            </Empty>
          )}
          {verdict ? (
            <p className="mt-3 text-[13px]">{verdict}</p>
          ) : (
            tracked.length > 0 && (
              <p className="mt-3 text-[13px] text-muted">
                {tracked.length} of {S.length} sessions tracked so far; a trend needs 10.
              </p>
            )
          )}
        </Panel>
        <Panel>
          <div className="mb-3 flex items-center justify-between">
            <Eyebrow>Focus</Eyebrow>
            <Button size="sm" variant="ghost" onClick={() => go("board")}>
              Board <ArrowRight size={12} />
            </Button>
          </div>
          {focus.length ? (
            <div className="flex flex-col divide-y divide-line">
              {focus.map((t) => {
                const overdue = t.due_at && +new Date(t.due_at + "T23:59:59") < Date.now();
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => go("board", "all", t.id)}
                    className="group flex flex-col gap-1 py-2.5 text-left first:pt-0"
                  >
                    <span className="flex items-center gap-2 text-[13.5px] font-medium group-hover:text-accent">
                      {t.priority >= 2 && (
                        <Flag
                          size={12}
                          fill="currentColor"
                          className={t.priority === 3 ? "text-bad" : "text-ochre"}
                        />
                      )}
                      {t.title}
                    </span>
                    <span className="flex items-center gap-3 text-[11px] text-muted">
                      <CategoryBadge id={t.category_id} />
                      {t.due_at && (
                        <span
                          className={cx(
                            "inline-flex items-center gap-1",
                            overdue && "font-semibold text-bad",
                          )}
                        >
                          <CalendarDays size={11} /> {overdue ? "overdue · " : ""}
                          {fmtShort(t.due_at)}
                        </span>
                      )}
                      <span>{columns.find((c) => c.id === t.column_id)?.name}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <Empty>Nothing urgent. Tasks with a due date or high priority show up here.</Empty>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <Eyebrow className="mb-3">Rules added per week</Eyebrow>
          {L.length ? (
            <BarChart data={weekly(L, "created_at")} />
          ) : (
            <Empty>No rules yet. Run /learn-rule after correcting Claude.</Empty>
          )}
          <p className="mt-2 text-[12px] text-muted">The highlighted bar is the current week.</p>
        </Panel>
        <Panel>
          <Eyebrow className="mb-1">{usageTracked ? "Most-used rules" : "Newest rules"}</Eyebrow>
          {!usageTracked && L.length > 0 && (
            <p className="mb-3 text-[12px] text-muted">
              Pro Workflow doesn't record rule usage yet, so these are the latest additions.
            </p>
          )}
          {top.length ? (
            <div className="flex flex-col divide-y divide-line">
              {top.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => go("rules", r.id)}
                  className="flex items-baseline gap-2.5 py-2 text-left text-[13px] first:pt-0 hover:text-accent"
                >
                  <span className="w-12 shrink-0 text-right font-mono text-[12px] text-accent">
                    {usageTracked ? `${r.times_applied || 0}×` : fmtShort(r.created_at)}
                  </span>
                  <span className="min-w-0 flex-1">{r.rule}</span>
                </button>
              ))}
            </div>
          ) : (
            <Empty>Nothing yet.</Empty>
          )}
        </Panel>
        <Panel>
          <Eyebrow className="mb-3">Rules by category</Eyebrow>
          {catArr.length ? (
            catArr.map(([c, v]) => (
              <div
                key={c}
                className="mb-2 grid grid-cols-[minmax(0,100px)_minmax(0,1fr)_28px] items-center gap-2 text-[13px]"
              >
                <span className="truncate">{c}</span>
                <span className="h-2 overflow-hidden rounded bg-sunk">
                  <span
                    className="block h-full rounded bg-accent"
                    style={{ width: `${(v / cmax) * 100}%` }}
                  />
                </span>
                <span className="text-right font-mono text-[12px] text-muted">{v}</span>
              </div>
            ))
          ) : (
            <Empty>Nothing yet.</Empty>
          )}
        </Panel>
      </div>

      {wikis.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold">Recently updated wikis</h2>
            <Button size="sm" onClick={() => go("wikis")}>
              All wikis
            </Button>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
            {wikis.map((w) => (
              <button
                key={w.slug}
                type="button"
                onClick={() => go("wikis", w.slug)}
                className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-4 text-left hover:border-accent/60 hover:shadow-card"
              >
                <span className="font-read text-[18px] font-semibold">{w.title}</span>
                <span className="flex gap-3 text-[12px] text-muted">
                  <span>
                    <b className="font-medium text-fg">{w.pages}</b> pages
                  </span>
                  <span>updated {ago(w.updated_at)}</span>
                </span>
                <Pill className="self-start font-mono">{w.slug}</Pill>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
