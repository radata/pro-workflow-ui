import {
  ArrowLeft,
  Check,
  FilePlus2,
  FlaskConical,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CategoryOptions } from "../components/CategoryTree";
import {
  Button,
  cx,
  Empty,
  Eyebrow,
  Field,
  Input,
  Modal,
  Panel,
  Pill,
  Select,
  Textarea,
} from "../components/ui";
import { fmtD, fmtDT, plural, slugify, txt } from "../lib/format";
import { renderMd } from "../lib/markdown";
import {
  pageSave,
  q,
  seed,
  wikiCat,
  wikiProject,
  type Learning,
  type Page,
  type Wiki,
} from "../lib/model";
import { copyRef, uiUrl, headingSlug, joinPath } from "../lib/reference";
import { go } from "../lib/route";
import { useUI, useQ } from "../store";

type Source = {
  id: number;
  url: string | null;
  title: string | null;
  fetched_at: string;
  fetcher: string | null;
};
type Claim = {
  id: number;
  page_id: number;
  source_id: number | null;
  text: string;
  confidence: number | null;
  last_verified_at: string;
};
type Seed = {
  id: number;
  query: string;
  status: string;
  parent_id: number | null;
  depth: number;
  created_at: string;
};
type Tab = "seeds" | "sources" | "pages" | "claims";

const confColor = (v: number) =>
  v >= 0.85 ? "var(--good)" : v >= 0.65 ? "var(--ochre)" : "var(--bad)";

export function WikiDetail({
  slug,
  tab: tabRaw,
  pageId,
  section,
}: {
  slug: string;
  tab?: string;
  pageId?: number;
  section?: string;
}) {
  const { db, mutate } = useUI();
  const tab = (
    ["seeds", "sources", "pages", "claims"].includes(tabRaw ?? "") ? tabRaw : "pages"
  ) as Tab;
  const w = useQ((d) => d.get<Wiki>("SELECT * FROM wikis WHERE slug=?", [slug]), [slug]);
  const pages = useQ(
    (d) =>
      d.all<Page>("SELECT * FROM wiki_pages WHERE wiki_slug=? ORDER BY page_type, title", [slug]),
    [slug],
  );
  const sources = useQ(
    (d) =>
      d.has("wiki_sources")
        ? d.all<Source>("SELECT * FROM wiki_sources WHERE wiki_slug=? ORDER BY fetched_at DESC", [
            slug,
          ])
        : [],
    [slug],
  );
  const claims = useQ(
    (d) =>
      d.has("wiki_claims")
        ? d.all<Claim>(
            "SELECT c.* FROM wiki_claims c JOIN wiki_pages p ON p.id=c.page_id WHERE p.wiki_slug=?",
            [slug],
          )
        : [],
    [slug],
  );
  const seeds = useQ(
    (d) =>
      d.has("wiki_seeds")
        ? d.all<Seed>(
            "SELECT * FROM wiki_seeds WHERE wiki_slug=? ORDER BY created_at DESC, id DESC",
            [slug],
          )
        : [],
    [slug],
  );
  const rules = useQ(
    (d) =>
      d.has("learnings_wiki")
        ? d.all<Learning>(
            "SELECT l.* FROM learnings l JOIN learnings_wiki lw ON lw.learning_id=l.id WHERE lw.wiki_slug=?",
            [slug],
          )
        : [],
    [slug],
  );
  const wcat = useQ(q.wikiCats);
  const wproj = useQ(q.wikiProjects);
  const projectCats = useQ(q.projectCats);
  const projects = useQ(q.projects);
  const cats = useQ(q.categories);
  const inherited = cats.find((c) => c.id === projectCats[wproj[slug] ?? ""])?.name;
  if (!w)
    return (
      <Empty>
        No wiki called <span className="font-mono">{slug}</span>.{" "}
        <button type="button" className="text-accent underline" onClick={() => go("wikis")}>
          Back to the library
        </button>
      </Empty>
    );
  const pending = seeds.filter((s) => s.status === "pending").length;
  const stages: [Tab, string, number, string][] = [
    [
      "seeds",
      "Questions",
      seeds.length,
      `Research questions queued for the loop${pending ? `, ${pending} waiting` : ""}.`,
    ],
    ["sources", "Sources", sources.length, "Pages, papers and repos fetched to answer them."],
    ["pages", "Pages", pages.length, "Markdown notes written from those sources."],
    ["claims", "Claims", claims.length, "Single facts, each tied to a source with a confidence."],
  ];
  const setTab = (t: Tab) => go("wikis", slug, t, t === "pages" ? pageId : undefined);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <button
          type="button"
          onClick={() => go("wikis")}
          className="inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline"
        >
          <ArrowLeft size={14} /> Library
        </button>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-read text-[34px] leading-tight font-semibold">{w.title}</h1>
          <div className="font-mono text-[12px] break-all text-muted">{w.root_path}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="acc">{w.flavor}</Pill>
          <Pill>{w.scope} scope</Pill>
          <button
            type="button"
            title="Toggle auto-research"
            onClick={() =>
              mutate([
                {
                  sql: "UPDATE wikis SET auto_research=?, updated_at=datetime('now') WHERE slug=?",
                  params: [w.auto_research ? 0 : 1, w.slug],
                },
              ])
            }
          >
            <Pill
              tone={w.auto_research ? "och" : undefined}
              className="cursor-pointer hover:ring-1 hover:ring-ochre"
            >
              <FlaskConical size={10} /> auto-research {w.auto_research ? "on" : "off"}
            </Pill>
          </button>
          <input
            list="pwui-wiki-projects"
            defaultValue={wproj[w.slug] ?? ""}
            key={wproj[w.slug] ?? ""}
            placeholder="Project"
            aria-label="Project"
            title="Project: the wiki takes this project's category unless it has its own"
            className="h-7 w-36 rounded-md border border-line bg-panel px-2 text-xs"
            onBlur={(e) =>
              e.target.value.trim() !== (wproj[w.slug] ?? "") &&
              mutate(wikiProject(w.slug, e.target.value.trim() || null))
            }
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          <datalist id="pwui-wiki-projects">
            {projects.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <Select
            value={wcat[w.slug] ?? ""}
            onChange={(e) => mutate(wikiCat(w.slug, e.target.value || null))}
            className="h-7 w-auto text-xs"
            aria-label="Category"
          >
            <option value="">{inherited ? `${inherited} (from project)` : "Uncategorized"}</option>
            <CategoryOptions />
          </Select>
        </div>
      </div>

      <div>
        <Eyebrow className="mb-2">How this wiki grows</Eyebrow>
        <div
          role="tablist"
          className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-panel md:grid-cols-4"
        >
          {stages.map(([k, label, n, d], i) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cx(
                "relative border-line p-4 text-left transition-colors",
                i > 0 && "md:border-l",
                i % 2 === 1 && "border-l",
                i >= 2 && "border-t md:border-t-0",
                tab === k ? "bg-accent-soft" : "hover:bg-sunk/60",
              )}
            >
              <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-accent">
                {label}
              </div>
              <div className="font-mono text-[24px] tabular-nums">{n}</div>
              <div className="text-[12px] leading-snug text-muted">{d}</div>
              {i < 3 && (
                <span
                  aria-hidden
                  className="absolute top-1/2 -right-[7px] z-[1] hidden size-3 -translate-y-1/2 rotate-45 border-t border-r border-line bg-inherit md:block"
                />
              )}
            </button>
          ))}
        </div>
        {rules.length > 0 && (
          <p className="mt-3 text-[13px] text-muted">
            {plural(rules.length, "rule is", "rules are")} scoped to this wiki:{" "}
            {rules.map((r, i) => (
              <span key={r.id}>
                {i > 0 && "; "}
                <button
                  type="button"
                  className="font-medium text-fg hover:text-accent"
                  onClick={() => go("rules", r.id)}
                >
                  {r.rule}
                </button>
              </span>
            ))}
          </p>
        )}
      </div>

      {tab === "pages" && (
        <Reader
          w={w}
          pages={pages}
          sources={sources}
          claims={claims}
          pageId={pageId}
          section={section}
        />
      )}
      {tab === "claims" && <Claims w={w} pages={pages} sources={sources} claims={claims} />}
      {tab === "sources" && <Sources sources={sources} claims={claims} slug={w.slug} />}
      {tab === "seeds" && db.has("wiki_seeds") && <Seeds w={w} seeds={seeds} />}
    </div>
  );
}

/* ---------- reader ---------- */
function resolveLink(pages: Page[], href: string, from: string) {
  const clean = decodeURIComponent(href.split("#")[0]);
  if (!clean) return undefined;
  const base = from.split("/").slice(0, -1);
  const parts = clean.startsWith("/") ? clean.slice(1).split("/") : [...base, ...clean.split("/")];
  const out: string[] = [];
  parts.forEach((p) => (p === ".." ? out.pop() : p && p !== "." && out.push(p)));
  const full = out.join("/");
  return (
    pages.find((p) => p.rel_path === full) ||
    pages.find((p) => p.rel_path.endsWith("/" + clean.replace(/^(\.\.\/|\.\/)+/, ""))) ||
    pages.find((p) => p.rel_path.split("/").pop() === clean.split("/").pop())
  );
}
const wikiLinks = (md: string, pages: Page[]) =>
  md.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_a, t: string, label?: string) => {
    const tgt = pages.find(
      (x) =>
        x.title.toLowerCase() === t.trim().toLowerCase() ||
        x.rel_path.split("/").pop()!.replace(/\.md$/, "") === t.trim(),
    );
    return tgt ? `[${label || t}](/${tgt.rel_path})` : label || t;
  });

/** Drop the leading "# Title" and summary paragraph when they just repeat the page header. */
function stripHeader(md: string, p: Page) {
  const norm = (s: string) =>
    s
      .replace(/^\s*>\s*/, "")
      .replace(/[*_`]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const ln = md.replace(/^\uFEFF/, "").split("\n");
  let i = 0;
  const skip = () => {
    while (i < ln.length && !ln[i].trim()) i++;
  };
  skip();
  if (i < ln.length && /^#\s+/.test(ln[i]) && norm(ln[i].replace(/^#\s+/, "")) === norm(p.title))
    (ln.splice(i, 1), skip());
  const sum = String(p.summary || "").trim();
  let j = i;
  while (j < ln.length && ln[j].trim()) j++;
  if (
    j > i &&
    sum &&
    norm(
      ln
        .slice(i, j)
        .map((l) => l.replace(/^\s*>\s?/, ""))
        .join(" "),
    ) === norm(sum)
  )
    ln.splice(i, j - i);
  return ln.join("\n");
}

function Reader({
  w,
  pages,
  sources,
  claims,
  pageId,
  section,
}: {
  w: Wiki;
  pages: Page[];
  sources: Source[];
  claims: Claim[];
  pageId?: number;
  section?: string;
}) {
  const { db, mutate, source, toast } = useUI();
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [creating, setCreating] = useState(false);
  const pageRef = useRef<HTMLElement>(null);
  const current =
    pages.find((p) => p.id === pageId) ?? pages.find((p) => p.page_type === "overview") ?? pages[0];
  useEffect(() => {
    setEditing(false);
  }, [current?.id]);

  const hits = useMemo(() => {
    const f = filter.toLowerCase().trim();
    if (!f) return null;
    const like = `%${f}%`;
    return new Set(
      db
        .all<{ id: number }>(
          "SELECT id FROM wiki_pages WHERE wiki_slug=? AND (lower(title) LIKE ? OR lower(coalesce(summary,'')) LIKE ? OR lower(coalesce(content,'')) LIKE ?)",
          [w.slug, like, like, like],
        )
        .map((r) => r.id),
    );
  }, [filter, db, w.slug, pages]);
  const groups = useMemo(() => {
    const g: Record<string, Page[]> = {};
    pages.forEach((p) => (g[p.page_type || "other"] ??= []).push(p));
    return Object.entries(g);
  }, [pages]);

  const html = useMemo(() => {
    if (!current) return "";
    const raw = renderMd(wikiLinks(stripHeader(txt(current.content), current), pages));
    const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, "text/html");
    doc.querySelectorAll("a[href]").forEach((a) => {
      const h = a.getAttribute("href")!;
      if (/^[a-z]+:/i.test(h)) {
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener");
        return;
      }
      const t = resolveLink(pages, h, current.rel_path);
      if (t) a.setAttribute("data-page", String(t.id));
      else (a.classList.add("missing"), a.setAttribute("title", "Page not found in this wiki"));
    });
    // Heading anchors: an id per heading plus a "#", "##" or "###" marker that copies a
    // reference to that section. Built after DOMPurify, from text we control.
    const seen: Record<string, number> = {};
    doc.querySelectorAll("h1, h2, h3").forEach((h) => {
      const base = headingSlug(h.textContent ?? "");
      const id = seen[base] ? `${base}-${seen[base]}` : base;
      seen[base] = (seen[base] ?? 0) + 1;
      h.id = `sec-${id}`;
      const a = doc.createElement("a");
      a.className = "hanchor";
      a.setAttribute("data-section", id);
      a.setAttribute("href", `#/wikis/${w.slug}/pages/${current.id}/${id}`);
      a.setAttribute("title", "Copy a reference to this section");
      a.textContent = "#".repeat(+h.tagName[1]);
      h.append(" ", a);
    });
    return doc.body.firstElementChild!.innerHTML;
  }, [current, pages, w.slug]);

  // Deep link to a section: scroll it into view once the page has rendered.
  useEffect(() => {
    if (!section || editing) return;
    const el = document.getElementById(`sec-${section}`);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: "start", behavior: "smooth" }));
  }, [section, html, editing]);

  const copyPageRef = (sectionId?: string) => {
    if (!current) return;
    // Heading text without its own "##" marker (headings can hold code, links, emphasis).
    const h = sectionId ? document.getElementById(`sec-${sectionId}`) : null;
    const heading = h
      ? [...h.childNodes]
          .filter((n) => !(n instanceof Element && n.classList.contains("hanchor")))
          .map((n) => n.textContent)
          .join("")
          .trim()
      : undefined;
    void copyRef(
      uiUrl("wikis", w.slug, "pages", current.id, ...(sectionId ? [sectionId] : [])),
      `wiki page ${current.id} · ${joinPath(w.root_path, current.rel_path)}${heading ? ` § ${heading}` : ""}`,
      toast,
    );
  };

  const backlinks = useMemo(() => {
    if (!current) return [];
    return pages.filter((o) => {
      if (o.id === current.id) return false;
      const c = txt(o.content);
      const re = /\]\(([^)\s]+)\)/g;
      let m;
      while ((m = re.exec(c)))
        if (resolveLink(pages, m[1], o.rel_path)?.id === current.id) return true;
      return c.toLowerCase().includes("[[" + current.title.toLowerCase());
    });
  }, [current, pages]);

  const srcById = useMemo(() => Object.fromEntries(sources.map((s) => [s.id, s])), [sources]);
  const pageClaims = claims
    .filter((c) => c.page_id === current?.id)
    .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
  const writes = source.mode === "server" && source.server?.writeFiles;
  const openPage = (id: number) => go("wikis", w.slug, "pages", id);

  const save = async () => {
    if (!current) return;
    const r = await pageSave(w, current.rel_path, draft);
    if (
      mutate(r.ops, r.files, writes ? `Saved and wrote ${current.rel_path}` : "Saved to the index")
    )
      setEditing(false);
  };

  if (!pages.length)
    return (
      <>
        <Empty>
          No pages yet.{" "}
          <button type="button" className="text-accent underline" onClick={() => setCreating(true)}>
            Write the first one
          </button>{" "}
          or run the research loop.
        </Empty>
        {creating && <NewPage w={w} onClose={() => setCreating(false)} onCreated={openPage} />}
      </>
    );

  return (
    <div className="grid items-start gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
      <div className="scroll-thin flex min-w-0 flex-col gap-3 md:sticky md:top-[116px] md:max-h-[calc(100vh-140px)] md:overflow-y-auto">
        <Panel className="!p-3">
          <div className="mb-3 flex gap-2">
            <div className="relative flex-1">
              <Search
                size={13}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
              />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search this wiki"
                className="pl-7"
                aria-label="Search this wiki"
              />
            </div>
            <Button
              size="icon"
              className="size-8"
              aria-label="New page"
              title="New page"
              onClick={() => setCreating(true)}
            >
              <FilePlus2 size={14} />
            </Button>
          </div>
          {groups.map(([g, ps]) => {
            const vis = ps.filter((p) => !hits || hits.has(p.id));
            if (!vis.length) return null;
            return (
              <div key={g} className="mb-3 last:mb-0">
                <Eyebrow className="mb-1 px-2">{g}</Eyebrow>
                {vis.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => openPage(p.id)}
                    aria-current={p.id === current?.id}
                    className={cx(
                      "block w-full rounded-md px-2 py-1.5 text-left text-[13px] leading-snug",
                      p.id === current?.id
                        ? "bg-accent-soft font-medium text-accent"
                        : "hover:bg-sunk",
                    )}
                  >
                    {p.title}
                  </button>
                ))}
              </div>
            );
          })}
          {hits && hits.size === 0 && (
            <p className="px-2 text-[13px] text-muted">No pages match.</p>
          )}
        </Panel>
        <Panel>
          <Eyebrow className="mb-3">Claims on this page</Eyebrow>
          {pageClaims.length ? (
            <div className="flex flex-col divide-y divide-line">
              {pageClaims.map((c) => (
                <ClaimRow key={c.id} c={c} s={c.source_id ? srcById[c.source_id] : undefined} />
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-muted">
              No claims recorded. Claims are added by the research loop.
            </p>
          )}
        </Panel>
        <Panel>
          <Eyebrow className="mb-2">Linked from</Eyebrow>
          {backlinks.length ? (
            backlinks.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => openPage(o.id)}
                className="block py-1 text-left text-[13px] font-medium text-accent hover:underline"
              >
                {o.title}
              </button>
            ))
          ) : (
            <p className="text-[13px] text-muted">No other page links here.</p>
          )}
        </Panel>
      </div>

      {current && (
        <article
          ref={pageRef}
          className="anim-in min-w-0 rounded-xl border border-line bg-panel px-6 py-6 sm:px-9 sm:py-8"
          key={current.id}
        >
          <div className="mb-1 flex items-start justify-between gap-3">
            <div className="font-mono text-[11px] break-all text-muted">{current.rel_path}</div>
            {!editing ? (
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  title="Copy a reference to this page, to paste to Claude"
                  onClick={() => copyPageRef()}
                >
                  <Link2 size={12} /> Reference
                </Button>
                <Button
                  size="sm"
                  onClick={() => (setDraft(txt(current.content)), setEditing(true))}
                >
                  <Pencil size={12} /> Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Delete page"
                  title="Remove from index"
                  onClick={() => {
                    if (
                      confirm(
                        `Remove "${current.title}" from the index? The markdown file on disk is not deleted; a reindex brings it back.`,
                      )
                    ) {
                      mutate(
                        [{ sql: "DELETE FROM wiki_pages WHERE id=?", params: [current.id] }],
                        [],
                        "Page removed from the index",
                      );
                      go("wikis", w.slug, "pages");
                    }
                  }}
                >
                  <Trash2 size={12} />
                </Button>
              </div>
            ) : (
              <div className="flex gap-1">
                <Button size="sm" onClick={() => setEditing(false)}>
                  <X size={12} /> Cancel
                </Button>
                <Button size="sm" variant="primary" onClick={save}>
                  <Check size={12} /> Save
                </Button>
              </div>
            )}
          </div>
          {editing ? (
            <div className="mt-3 flex flex-col gap-2">
              <p className="text-[12px] text-muted">
                Title and summary come from the first <span className="font-mono"># heading</span>{" "}
                and paragraph, the same way <span className="font-mono">wiki-cli reindex</span>{" "}
                reads them.{" "}
                {writes
                  ? "Saving also writes the markdown file."
                  : "In browser mode only the index changes; run UI with its server to write the file too."}
              </p>
              <div className="grid gap-3 xl:grid-cols-2">
                <Textarea
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) =>
                    (e.metaKey || e.ctrlKey) && e.key === "s" && (e.preventDefault(), save())
                  }
                  className="min-h-[480px] font-mono text-[12.5px]"
                />
                <div
                  className="md hidden max-h-[600px] overflow-y-auto rounded-md border border-line p-4 xl:block"
                  dangerouslySetInnerHTML={{ __html: renderMd(wikiLinks(draft, pages)) }}
                />
              </div>
            </div>
          ) : (
            <>
              <h1 className="mt-1 mb-2 font-read text-[34px] leading-[1.1] font-semibold">
                {current.title}
              </h1>
              {current.summary && (
                <p className="mb-6 max-w-[65ch] font-read text-[18px] text-muted italic">
                  {String(current.summary)
                    .replace(/^\s*>\s*/, "")
                    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_a, t, l) => l || t)
                    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
                    .replace(/[*_`]/g, "")}
                </p>
              )}
              <div
                className="md"
                onClick={(e) => {
                  const anchor = (e.target as HTMLElement).closest(
                    "a.hanchor",
                  ) as HTMLAnchorElement | null;
                  if (anchor) {
                    e.preventDefault();
                    const id = anchor.dataset.section!;
                    copyPageRef(id);
                    go("wikis", w.slug, "pages", current.id, id);
                    return;
                  }
                  const a = (e.target as HTMLElement).closest(
                    "a[data-page]",
                  ) as HTMLAnchorElement | null;
                  if (a) {
                    e.preventDefault();
                    openPage(+a.dataset.page!);
                    pageRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
                  } else if ((e.target as HTMLElement).closest("a.missing")) e.preventDefault();
                }}
                dangerouslySetInnerHTML={{
                  __html:
                    html ||
                    '<p class="text-muted">This page has no content stored in the index.</p>',
                }}
              />
              <p className="mt-8 flex items-center gap-2 border-t border-line pt-4 text-[12px] text-muted">
                {current.page_type && <Pill>{current.page_type}</Pill>} updated{" "}
                {fmtDT(current.updated_at)}
              </p>
            </>
          )}
        </article>
      )}
      {creating && <NewPage w={w} onClose={() => setCreating(false)} onCreated={openPage} />}
    </div>
  );
}

function ClaimRow({ c, s }: { c: Claim; s?: Source }) {
  const v = c.confidence ?? 0;
  return (
    <div className="py-2.5 text-[13px] leading-snug first:pt-0 last:pb-0">
      {c.text}
      <div className="mt-1.5 flex items-center gap-2 font-mono text-[10.5px] text-muted">
        <span className="h-1 flex-1 overflow-hidden rounded-full bg-sunk">
          <span
            className="block h-full rounded-full"
            style={{ width: `${v * 100}%`, background: confColor(v) }}
          />
        </span>
        {Math.round(v * 100)}%
      </div>
      <div className="mt-1 text-[12px]">
        {s ? (
          s.url ? (
            <a href={s.url} target="_blank" rel="noopener" className="text-accent hover:underline">
              {s.title || s.url}
            </a>
          ) : (
            <span className="text-muted">{s.title || "source"}</span>
          )
        ) : (
          <Pill tone="bad">no source</Pill>
        )}
      </div>
    </div>
  );
}

function NewPage({
  w,
  onClose,
  onCreated,
}: {
  w: Wiki;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const { mutate, db } = useUI();
  const [title, setTitle] = useState("");
  const [folder, setFolder] = useState("concepts");
  const rel = `wiki/${folder ? folder.replace(/^\/|\/$/g, "") + "/" : ""}${slugify(title) || "untitled"}.md`;
  const exists = !!db.get("SELECT 1 FROM wiki_pages WHERE wiki_slug=? AND rel_path=?", [
    w.slug,
    rel,
  ]);
  const create = async () => {
    const r = await pageSave(w, rel, `# ${title.trim()}\n\n`);
    if (mutate(r.ops, r.files, "Page created")) {
      const id = db.get<{ id: number }>(
        "SELECT id FROM wiki_pages WHERE wiki_slug=? AND rel_path=?",
        [w.slug, rel],
      )?.id;
      onClose();
      if (id) onCreated(id);
    }
  };
  return (
    <Modal
      title="New page"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!title.trim() || exists} onClick={create}>
            Create page
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Title">
          <Input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && title.trim() && !exists && create()}
            placeholder="Reciprocal rank fusion"
          />
        </Field>
        <Field
          label="Folder"
          hint={
            <span className={cx("font-mono", exists && "text-bad")}>
              {rel}
              {exists && " already exists"}
            </span>
          }
        >
          <Select value={folder} onChange={(e) => setFolder(e.target.value)}>
            {["concepts", "entities", "modules", "notes", "sources", ""].map((f) => (
              <option key={f} value={f}>
                {f ? `wiki/${f}/` : "wiki/ (top level)"}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

/* ---------- claims, sources, seeds ---------- */
function Claims({
  w,
  pages,
  sources,
  claims,
}: {
  w: Wiki;
  pages: Page[];
  sources: Source[];
  claims: Claim[];
}) {
  const byId = Object.fromEntries(pages.map((p) => [p.id, p]));
  const src = Object.fromEntries(sources.map((s) => [s.id, s]));
  const cs = [...claims].sort((a, b) => (a.confidence ?? 0) - (b.confidence ?? 0));
  if (!cs.length) return <Empty>No claims yet.</Empty>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-muted">
        Every fact in the wiki, weakest first. Low-confidence or unsourced claims are the ones to
        check before trusting them.
      </p>
      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
        {cs.map((c) => {
          const v = c.confidence ?? 0;
          const s = c.source_id ? src[c.source_id] : undefined;
          return (
            <div
              key={c.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-4 py-3"
            >
              <div className="text-[14px]">{c.text}</div>
              <div className="font-mono text-[12px]" style={{ color: confColor(v) }}>
                {Math.round(v * 100)}%
              </div>
              <div className="col-span-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                {byId[c.page_id] && (
                  <button
                    type="button"
                    className="font-medium text-accent hover:underline"
                    onClick={() => go("wikis", w.slug, "pages", c.page_id)}
                  >
                    {byId[c.page_id].title}
                  </button>
                )}
                <span>·</span>
                {s ? (
                  s.url ? (
                    <a href={s.url} target="_blank" rel="noopener" className="hover:underline">
                      {s.title || s.url}
                    </a>
                  ) : (
                    s.title || "source"
                  )
                ) : (
                  <Pill tone="bad">no source</Pill>
                )}
                <span>· verified {fmtD(c.last_verified_at)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Sources({ sources, claims, slug }: { sources: Source[]; claims: Claim[]; slug: string }) {
  const per: Record<number, number> = {};
  claims.forEach((c) => c.source_id && (per[c.source_id] = (per[c.source_id] ?? 0) + 1));
  if (!sources.length)
    return (
      <Empty>
        No sources yet. Sources appear after{" "}
        <span className="font-mono">/wiki research {slug}</span> runs.
      </Empty>
    );
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full text-[13px]">
        <thead className="bg-sunk text-left text-[11px] uppercase tracking-wide text-muted">
          <tr>
            <th className="px-4 py-2 font-semibold">Source</th>
            <th className="px-4 py-2 font-semibold">Fetched by</th>
            <th className="px-4 py-2 text-right font-semibold">Claims backed</th>
            <th className="px-4 py-2 font-semibold">Fetched</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {sources.map((s) => (
            <tr key={s.id}>
              <td className="min-w-60 px-4 py-2.5">
                {s.url ? (
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener"
                    className="font-medium text-accent hover:underline"
                  >
                    {s.title || s.url}
                  </a>
                ) : (
                  <span className="font-medium">{s.title || "(untitled)"}</span>
                )}
                {s.url && <div className="font-mono text-[11px] break-all text-muted">{s.url}</div>}
              </td>
              <td className="px-4 py-2.5">{s.fetcher ? <Pill>{s.fetcher}</Pill> : "—"}</td>
              <td className="px-4 py-2.5 text-right font-mono tabular-nums">{per[s.id] ?? 0}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{fmtD(s.fetched_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STATUS_TONE: Record<string, "och" | "good" | "acc" | "bad" | undefined> = {
  pending: "och",
  done: "good",
  running: "acc",
  failed: "bad",
};

function Seeds({ w, seeds }: { w: Wiki; seeds: Seed[] }) {
  const { mutate } = useUI();
  const [text, setText] = useState("");
  const [parent, setParent] = useState("");
  const byId = Object.fromEntries(seeds.map((s) => [s.id, s]));
  // Show as a tree: roots first, children under their parent.
  const ordered = useMemo(() => {
    const kids: Record<string, Seed[]> = {};
    seeds.forEach((s) =>
      (kids[s.parent_id && byId[s.parent_id] ? s.parent_id : "root"] ??= []).push(s),
    );
    const out: Seed[] = [];
    const walk = (k: string | number) => (kids[k] ?? []).forEach((s) => (out.push(s), walk(s.id)));
    walk("root");
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seeds]);
  const add = () => {
    if (!text.trim()) return;
    const p = parent ? byId[+parent] : null;
    if (
      mutate(
        seed.create(w.slug, text.trim(), p?.id ?? null, p ? p.depth + 1 : 0),
        [],
        "Question queued",
      )
    )
      setText("");
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[75ch] text-[13px] text-muted">
        The research loop takes a pending question, fetches sources, writes pages, then adds
        follow-up questions one level deeper. Queue questions here; the next{" "}
        <span className="font-mono">/wiki research {w.slug}</span> run picks them up.{" "}
        <span className="font-mono">touch ~/.pro-workflow/STOP</span> halts it.
      </p>
      <div className="flex flex-wrap gap-2 rounded-xl border border-line bg-panel p-3">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="Ask a research question…"
          className="min-w-60 flex-1"
        />
        <Select
          value={parent}
          onChange={(e) => setParent(e.target.value)}
          className="w-auto max-w-64"
          aria-label="Follow-up of"
        >
          <option value="">New root question</option>
          {seeds.map((s) => (
            <option key={s.id} value={s.id}>
              Follow-up of: {s.query.slice(0, 40)}
            </option>
          ))}
        </Select>
        <Button variant="primary" onClick={add} disabled={!text.trim()}>
          <Plus size={14} /> Queue
        </Button>
      </div>
      {ordered.length ? (
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full text-[13px]">
            <thead className="bg-sunk text-left text-[11px] uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-2 font-semibold">Question</th>
                <th className="px-4 py-2 font-semibold">Status</th>
                <th className="px-4 py-2 font-semibold">Came from</th>
                <th className="px-4 py-2 font-semibold">Queued</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ordered.map((s) => (
                <tr key={s.id} className="group">
                  <td
                    className="min-w-64 px-4 py-2.5"
                    style={{ paddingLeft: 16 + (s.depth || 0) * 18 }}
                  >
                    {s.depth > 0 && <span className="mr-1 text-muted">↳</span>}
                    {s.query}
                  </td>
                  <td className="px-4 py-2.5">
                    <label className="relative">
                      <Pill tone={STATUS_TONE[s.status]}>{s.status}</Pill>
                      <select
                        aria-label="Status"
                        value={s.status}
                        onChange={(e) => mutate(seed.status(s.id, e.target.value))}
                        className="absolute inset-0 cursor-pointer opacity-0"
                      >
                        {["pending", "running", "done", "failed"].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                  </td>
                  <td className="px-4 py-2.5 text-muted">
                    {s.parent_id && byId[s.parent_id] ? byId[s.parent_id].query : "you"}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted">{fmtD(s.created_at)}</td>
                  <td className="pr-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete question"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                      onClick={() => mutate(seed.remove(s.id))}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No research questions yet.</Empty>
      )}
    </div>
  );
}
