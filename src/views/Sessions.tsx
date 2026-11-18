import { useMemo, useState } from "react";
import { TrendChart } from "../components/Charts";
import { cx, Empty, Eyebrow, Panel, Pill, Select } from "../components/ui";
import { fmtD, fmtDT, parseD } from "../lib/format";
import { q } from "../lib/model";
import { useUI, useQ } from "../store";

export function Sessions() {
  const { db } = useUI();
  const all = useQ(q.sessions);
  const [proj, setProj] = useState("");
  const projs = useMemo(
    () => [...new Set(all.map((s) => s.project).filter(Boolean))].sort() as string[],
    [all],
  );
  const rows = useMemo(() => all.filter((s) => !proj || s.project === proj), [all, proj]);
  const totals = rows.reduce(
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
  if (!db.has("sessions")) return <Empty>No sessions table in this file.</Empty>;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-[70ch]">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Sessions</p>
          <h1 className="font-read text-[28px] font-semibold leading-tight">
            Every Claude Code session
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            Written by the session hooks. A falling corrections line means your rules are doing
            their job.
          </p>
        </div>
        <Select
          value={proj}
          onChange={(e) => setProj(e.target.value)}
          className="w-auto"
          aria-label="Project"
        >
          <option value="">All projects</option>
          {projs.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </Select>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel>
          <Eyebrow className="mb-3">Corrections per session</Eyebrow>
          <TrendChart
            pts={rows
              .slice(-60)
              .map((s) => ({ v: s.corrections_count || 0, label: fmtD(s.started_at) }))}
          />
        </Panel>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
          {[
            ["sessions", rows.length],
            ["prompts", totals.p],
            ["edits", totals.e],
            ["corrections", totals.c],
            ["prompts / session", rows.length ? (totals.p / rows.length).toFixed(1) : "0"],
            ["corrections / 10 prompts", totals.p ? ((totals.c / totals.p) * 10).toFixed(2) : "0"],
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
                {["Started", "Project", "Length", "Prompts", "Edits", "Corrections"].map((h, i) => (
                  <th key={h} className={cx("px-4 py-2 font-semibold", i > 1 && "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...rows].reverse().map((s) => (
                <tr key={s.id} className="hover:bg-sunk/40">
                  <td className="px-4 py-2 whitespace-nowrap">{fmtDT(s.started_at)}</td>
                  <td className="px-4 py-2">
                    {s.project || <span className="text-muted">—</span>}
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
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No sessions recorded yet.</Empty>
      )}
    </div>
  );
}
