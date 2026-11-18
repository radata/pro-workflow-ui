import { parseD } from "../lib/format";

const niceStep = (max: number) => {
  if (max <= 5) return 1;
  if (max <= 10) return 2;
  if (max <= 25) return 5;
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  return [1, 2, 5, 10].map((x) => x * p).find((x) => max / x <= 5) || p * 10;
};
const T = ({
  x,
  y,
  children,
  anchor = "middle",
}: {
  x: number;
  y: number;
  children: React.ReactNode;
  anchor?: "start" | "middle" | "end";
}) => (
  <text x={x} y={y} textAnchor={anchor} className="fill-muted font-mono" fontSize={10}>
    {children}
  </text>
);

export function weekly<T>(rows: T[], key: keyof T, weeks = 12) {
  const now = Date.now();
  const start = new Date(now - (weeks * 7 - 1) * 864e5);
  start.setHours(0, 0, 0, 0);
  const b = new Array(weeks).fill(0);
  rows.forEach((r) => {
    const d = parseD(r[key]);
    if (!d || d < start) return;
    b[Math.min(weeks - 1, Math.floor((+d - +start) / (7 * 864e5)))]++;
  });
  return b.map((v, i) => ({
    v,
    label: new Date(+start + i * 7 * 864e5).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
    }),
  }));
}

export function BarChart({ data, h = 150 }: { data: { v: number; label: string }[]; h?: number }) {
  const W = 560,
    pl = 26,
    pb = 20,
    pt = 10;
  const max = Math.max(1, ...data.map((d) => d.v));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const bw = (W - pl) / data.length;
  const y = (v: number) => pt + (h - pt - pb) * (1 - v / top);
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  return (
    <svg
      viewBox={`0 0 ${W} ${h}`}
      className="block h-auto w-full"
      role="img"
      aria-label="Bar chart"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pl} x2={W} y1={y(t)} y2={y(t)} className="stroke-line" />
          <T x={pl - 6} y={y(t) + 3} anchor="end">
            {t}
          </T>
        </g>
      ))}
      {data.map((d, i) => (
        <rect
          key={i}
          x={pl + i * bw + bw * 0.18}
          y={y(d.v)}
          width={bw * 0.64}
          height={Math.max(0, y(0) - y(d.v))}
          rx={2}
          className={i === data.length - 1 ? "fill-ochre" : "fill-accent"}
        >
          <title>{`${d.label}: ${d.v}`}</title>
        </rect>
      ))}
      {data.map(
        (d, i) =>
          i % 2 === (data.length - 1) % 2 && (
            <T key={"l" + i} x={pl + i * bw + bw / 2} y={h - 5}>
              {d.label}
            </T>
          ),
      )}
    </svg>
  );
}

export function TrendChart({ pts, h = 170 }: { pts: { v: number; label: string }[]; h?: number }) {
  if (pts.length < 2)
    return (
      <div className="rounded-lg border border-dashed border-line p-6 text-center text-[13px] text-muted">
        Needs at least two sessions to draw a trend.
      </div>
    );
  const W = 560,
    pl = 30,
    pb = 20,
    pt = 12,
    pr = 8;
  const max = Math.max(1, ...pts.map((p) => p.v));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => pl + ((W - pl - pr) * i) / (pts.length - 1);
  const y = (v: number) => pt + (h - pt - pb) * (1 - v / top);
  const avg = pts.map((_, i) => {
    const s = pts.slice(Math.max(0, i - 4), i + 1);
    return s.reduce((a, b) => a + b.v, 0) / s.length;
  });
  const line = avg.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = line + `L${x(pts.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const lbl = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  return (
    <svg
      viewBox={`0 0 ${W} ${h}`}
      className="block h-auto w-full"
      role="img"
      aria-label="Corrections per session"
    >
      <path d={area} className="fill-accent" opacity={0.1} />
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} className="stroke-line" />
          <T x={pl - 6} y={y(t) + 3} anchor="end">
            {t}
          </T>
        </g>
      ))}
      {pts.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.v)} r={2.6} className="fill-muted" opacity={0.55}>
          <title>{`${p.label}: ${p.v} corrections`}</title>
        </circle>
      ))}
      <path
        d={line}
        fill="none"
        className="stroke-accent"
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
      <circle
        cx={x(pts.length - 1)}
        cy={y(avg[avg.length - 1])}
        r={4}
        className="fill-accent stroke-panel"
        strokeWidth={2}
      />
      {lbl.map((i, k) => (
        <T key={k} x={x(i)} y={h - 5} anchor={k === 0 ? "start" : k === 2 ? "end" : "middle"}>
          {pts[i].label}
        </T>
      ))}
    </svg>
  );
}

export function Spark({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const W = 80,
    H = 22,
    max = Math.max(1, ...values);
  const d = values
    .map(
      (v, i) =>
        `${i ? "L" : "M"}${((W * i) / (values.length - 1)).toFixed(1)},${(H - 2 - ((H - 4) * v) / max).toFixed(1)}`,
    )
    .join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} width={W} height={H} aria-hidden>
      <path d={d} fill="none" className="stroke-accent" strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  );
}
