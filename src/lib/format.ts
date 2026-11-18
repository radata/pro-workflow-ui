export const parseD = (s: unknown): Date | null => {
  if (!s) return null;
  const str = String(s);
  const d = new Date(str.includes("T") ? str : str.replace(" ", "T") + "Z");
  return isNaN(+d) ? null : d;
};
export const fmtD = (s: unknown) => {
  const d = parseD(s);
  return d
    ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
    : "—";
};
export const fmtShort = (s: unknown) => {
  const d = parseD(s);
  return d ? d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "—";
};
export const fmtDT = (s: unknown) => {
  const d = parseD(s);
  return d
    ? d.toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
};
export const ago = (s: unknown) => {
  const d = parseD(s);
  if (!d) return "—";
  const m = (Date.now() - +d) / 6e4;
  if (m < 1) return "just now";
  if (m < 60) return Math.round(m) + "m ago";
  const h = m / 60;
  if (h < 24) return Math.round(h) + "h ago";
  const dd = h / 24;
  if (dd < 45) return Math.round(dd) + "d ago";
  return fmtD(s);
};
/** SQLite-style UTC timestamp, matching datetime('now'). */
export const nowSql = (offsetDays = 0) =>
  new Date(Date.now() + offsetDays * 864e5).toISOString().slice(0, 19).replace("T", " ");

export const uid = (prefix = "") =>
  prefix +
  (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(
    0,
    12,
  );

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** Some writers store text as BLOB; sql.js returns a Uint8Array for those. */
export const txt = (v: unknown) =>
  v instanceof Uint8Array ? new TextDecoder().decode(v) : String(v ?? "");

/** Same rules pro-workflow's wiki-cli uses, so a reindex produces identical rows. */
export const extractTitle = (md: string) => md.match(/^#\s+(.+)$/m)?.[1].trim() ?? null;
export const extractSummary = (md: string) => {
  const stripped = md
    .replace(/^---[\s\S]*?---\s*/m, "")
    .replace(/^#.*\n/m, "")
    .trim();
  return (stripped.split(/\n\n/)[0] || "").slice(0, 500) || null;
};
export const inferType = (rel: string) => {
  const parts = rel.split("/");
  if (/overview\.md$/.test(rel)) return "overview";
  const dir = parts.length > 2 ? parts[parts.length - 2] : "";
  return dir ? dir.replace(/s$/, "") : "page";
};

export const checklist = (md: string | null | undefined) => {
  const all = String(md ?? "").match(/^\s*[-*] \[( |x|X)\]/gm) ?? [];
  return { total: all.length, done: all.filter((m) => /x/i.test(m)).length };
};
