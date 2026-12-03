import { BookPlus, FlaskConical, Lock } from "lucide-react";
import { useMemo, useState } from "react";
import {
  ALL,
  CategoryBadge,
  CategoryOptions,
  CategoryTree,
  NONE,
} from "../components/CategoryTree";
import { Button, cx, Empty, Field, Input, Modal, Pill, Segmented, Select } from "../components/ui";
import { endDrag, startDrag } from "../lib/dnd";
import { ago, slugify } from "../lib/format";
import {
  buildTree,
  catPath,
  descendants,
  effectiveCat,
  flatten,
  pageSave,
  q,
  wikiCat,
  type Wiki,
} from "../lib/model";
import { go } from "../lib/route";
import { useUI, useQ } from "../store";
import { WikiDetail } from "./WikiDetail";

type WikiRow = Wiki & { pages: number; sources: number; claims: number; pending: number };

export function Wikis({ parts }: { parts: string[] }) {
  if (parts[0] && parts[0] !== "in")
    return (
      <div className="grid gap-6 lg:grid-cols-[232px_minmax(0,1fr)]">
        <WikiCategorySidebar slug={parts[0]} />
        <section className="min-w-0">
          <WikiDetail
            slug={parts[0]}
            tab={parts[1]}
            pageId={parts[2] ? +parts[2] : undefined}
            section={parts[3]}
          />
        </section>
      </div>
    );
  return <WikiLibrary selected={parts[1] || ALL} />;
}

/**
 * The category tree shared by the library and a wiki's own page. On a wiki page the
 * wiki's category is highlighted; picking a category opens the library filtered to it.
 */
function WikiCategorySidebar({ selected, slug }: { selected?: string; slug?: string }) {
  const { mutate } = useUI();
  const cats = useQ(q.categories);
  const wcat = useEffectiveWikiCats();
  const slugs = useQ((d) =>
    d.has("wikis") ? d.all<{ slug: string }>("SELECT slug FROM wikis").map((r) => r.slug) : [],
  );
  const valid = (s: string) => !!wcat[s] && cats.some((x) => x.id === wcat[s]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    slugs.forEach((s) => {
      const k = valid(s) ? wcat[s] : NONE;
      c[k] = (c[k] ?? 0) + 1;
    });
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slugs, wcat, cats]);
  const current = selected ?? (slug && valid(slug) ? wcat[slug] : NONE);

  return (
    <aside className="scroll-thin lg:sticky lg:top-[116px] lg:max-h-[calc(100vh-140px)] lg:overflow-y-auto">
      <CategoryTree
        noun="wiki"
        accept="wiki"
        selected={current}
        onSelect={(id) => go("wikis", "in", id)}
        counts={counts}
        onDropItem={(catId, item) =>
          mutate(
            wikiCat(item.id, catId),
            [],
            `Moved to ${cats.find((c) => c.id === catId)?.name ?? "Uncategorized"}`,
          )
        }
      />
    </aside>
  );
}

/** wiki slug -> category: the wiki's own, else its project's (see effectiveCat). */
export function useEffectiveWikiCats() {
  const own = useQ(q.wikiCats);
  const wproj = useQ(q.wikiProjects);
  const projectCats = useQ(q.projectCats);
  return useMemo(() => {
    const m: Record<string, string> = {};
    new Set([...Object.keys(own), ...Object.keys(wproj)]).forEach((s) => {
      const c = effectiveCat(own[s], wproj[s], projectCats);
      if (c) m[s] = c;
    });
    return m;
  }, [own, wproj, projectCats]);
}

function WikiLibrary({ selected }: { selected: string }) {
  const { db } = useUI();
  const cats = useQ(q.categories);
  const wcat = useEffectiveWikiCats();
  const [creating, setCreating] = useState(false);
  const wikis = useQ((d) =>
    d.has("wikis")
      ? d.all<WikiRow>(`SELECT w.*,
          (SELECT count(*) FROM wiki_pages p WHERE p.wiki_slug=w.slug) pages,
          ${d.has("wiki_sources") ? "(SELECT count(*) FROM wiki_sources s WHERE s.wiki_slug=w.slug)" : "0"} sources,
          ${d.has("wiki_claims") ? "(SELECT count(*) FROM wiki_claims c JOIN wiki_pages p ON p.id=c.page_id WHERE p.wiki_slug=w.slug)" : "0"} claims,
          ${d.has("wiki_seeds") ? "(SELECT count(*) FROM wiki_seeds s WHERE s.wiki_slug=w.slug AND s.status='pending')" : "0"} pending
          FROM wikis w ORDER BY w.updated_at DESC`)
      : [],
  );
  // Sections in tree order: each category that directly holds wikis, then uncategorised.
  const sections = useMemo(() => {
    const allowed = selected === ALL || selected === NONE ? null : descendants(cats, selected);
    const order = flatten(buildTree(cats));
    const out: { id: string; title: string; items: WikiRow[] }[] = [];
    for (const c of order) {
      if (allowed && !allowed.has(c.id)) continue;
      const items = wikis.filter((w) => wcat[w.slug] === c.id);
      if (items.length)
        out.push({
          id: c.id,
          title: catPath(cats, c.id)
            .map((x) => x.name)
            .join("  /  "),
          items,
        });
    }
    if (selected === ALL || selected === NONE) {
      const items = wikis.filter((w) => !wcat[w.slug] || !cats.some((x) => x.id === wcat[w.slug]));
      if (items.length) out.push({ id: NONE, title: "Uncategorized", items });
    }
    return selected === NONE ? out.filter((s) => s.id === NONE) : out;
  }, [cats, wikis, wcat, selected]);

  return (
    <div className="grid gap-6 lg:grid-cols-[232px_minmax(0,1fr)]">
      <WikiCategorySidebar selected={selected} />
      <section className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-[70ch]">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Wikis</p>
            <h1 className="font-read text-[28px] font-semibold leading-tight">
              {selected === ALL
                ? "Library"
                : selected === NONE
                  ? "Uncategorized"
                  : cats.find((c) => c.id === selected)?.name}
            </h1>
            <p className="mt-1 text-[13px] text-muted">
              Folders of markdown notes on one topic. When a prompt mentions the topic, the best
              matching pages are added to Claude's context automatically.
            </p>
          </div>
          {db.has("wikis") && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <BookPlus size={14} /> New wiki
            </Button>
          )}
        </div>
        {!db.has("wikis") ? (
          <Empty>
            This file has no wikis table. Create one in Claude Code with{" "}
            <span className="font-mono">/wiki init &lt;slug&gt;</span>.
          </Empty>
        ) : sections.length ? (
          sections.map((s) => (
            <div key={s.id} className="anim-in flex flex-col gap-3">
              <h2 className="flex items-center gap-2 text-[12px] font-semibold tracking-wide text-muted">
                {s.id !== NONE && s.title.includes("/") && (
                  <span className="font-normal">
                    {s.title.split("  /  ").slice(0, -1).join(" / ")} /
                  </span>
                )}
                {s.id !== NONE && <CategoryBadge id={s.id} className="!text-[12px] !text-fg" />}
                {s.id === NONE && <span className="text-fg">Uncategorized</span>}
                <span className="h-px flex-1 bg-line" />
                <span className="font-mono">{s.items.length}</span>
              </h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
                {s.items.map((w) => (
                  <WikiCard key={w.slug} w={w} />
                ))}
              </div>
            </div>
          ))
        ) : (
          <Empty>
            {wikis.length
              ? "No wikis in this category yet. Drag one here from another category."
              : "No wikis yet. Create one here or with /wiki init <slug>."}
          </Empty>
        )}
      </section>
      {creating && (
        <NewWiki
          onClose={() => setCreating(false)}
          defaultCat={selected === ALL || selected === NONE ? "" : selected}
        />
      )}
    </div>
  );
}

function WikiCard({ w }: { w: WikiRow }) {
  const [drag, setDrag] = useState(false);
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => (startDrag(e, { type: "wiki", id: w.slug }), setDrag(true))}
      onDragEnd={() => (endDrag(), setDrag(false))}
      onClick={() => go("wikis", w.slug)}
      className={cx(
        "group flex flex-col gap-3 rounded-xl border border-line bg-panel p-4 text-left transition hover:border-accent/60 hover:shadow-card",
        drag && "opacity-40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-read text-[19px] leading-tight font-semibold group-hover:text-accent">
          {w.title}
        </span>
        {!!w.private && (
          <Lock size={13} className="mt-1 shrink-0 text-muted" aria-label="Private" />
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Pill tone="acc">{w.flavor}</Pill>
        <Pill>{w.scope}</Pill>
        {!!w.auto_research && (
          <Pill tone="och">
            <FlaskConical size={10} /> auto-research
          </Pill>
        )}
      </div>
      <div className="grid grid-cols-4 gap-2 border-t border-line pt-3">
        {[
          ["pages", w.pages],
          ["sources", w.sources],
          ["claims", w.claims],
          ["queued", w.pending],
        ].map(([l, n]) => (
          <div key={l as string}>
            <div
              className={cx(
                "font-mono text-[15px] tabular-nums",
                l === "queued" && +n > 0 ? "text-ochre" : "text-fg",
              )}
            >
              {n}
            </div>
            <div className="text-[10.5px] text-muted">{l}</div>
          </div>
        ))}
      </div>
      <span className="truncate font-mono text-[11px] text-muted">
        {w.slug} · updated {ago(w.updated_at)}
      </span>
    </button>
  );
}

function NewWiki({ onClose, defaultCat }: { onClose: () => void; defaultCat: string }) {
  const { mutate, db, source } = useUI();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [flavor, setFlavor] = useState("research");
  const [scope, setScope] = useState<"global" | "project">("global");
  const [root, setRoot] = useState("");
  const [category, setCategory] = useState(defaultCat);
  const [auto, setAuto] = useState(false);
  const s = slugTouched ? slug : slugify(title);
  // Pro Workflow stores absolute root paths. Use the server's home, or infer it from existing wikis.
  const home = useMemo(() => {
    if (source.server?.home) return source.server.home;
    const r = db
      .all<{ root_path: string }>("SELECT root_path FROM wikis")
      .map((w) => w.root_path.match(/^(.*?)\/\.pro-workflow\//)?.[1])
      .find((x) => x && !x.startsWith("~"));
    return r ?? null;
  }, [db, source.server?.home]);
  const suggested = home
    ? scope === "global"
      ? `${home}/.pro-workflow/wikis/${s || "<slug>"}`
      : `${home}/code/<repo>/.claude/wikis/${s || "<slug>"}`
    : "";
  const rootPath = root.trim() || suggested;
  const absolute = /^(\/|[A-Za-z]:[\\/])/.test(rootPath);
  const taken = !!db.get("SELECT 1 FROM wikis WHERE slug=?", [s]);
  const ok = title.trim() && s && !taken && absolute && !rootPath.includes("<");

  const create = async () => {
    const w: Wiki = {
      slug: s,
      title: title.trim(),
      flavor,
      root_path: rootPath,
      scope,
      auto_research: auto ? 1 : 0,
      private: 0,
      created_at: "",
      updated_at: "",
    };
    const page = await pageSave(
      w,
      "wiki/overview.md",
      `# ${w.title}\n\nWhat this wiki covers, and the questions it should answer.\n`,
    );
    const ops = [
      {
        sql: "INSERT INTO wikis(slug,title,flavor,root_path,scope,auto_research,private,created_at,updated_at) VALUES(?,?,?,?,?,?,0,datetime('now'),datetime('now'))",
        params: [w.slug, w.title, w.flavor, w.root_path, w.scope, w.auto_research],
      },
      ...page.ops,
      ...(category ? wikiCat(w.slug, category) : []),
    ];
    if (mutate(ops, page.files, `Created ${w.title}`)) {
      onClose();
      go("wikis", w.slug);
    }
  };

  return (
    <Modal
      title="New wiki"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!ok} onClick={create}>
            Create wiki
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
            placeholder="Agent memory"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Slug"
            hint={
              taken ? (
                <span className="text-bad">A wiki with this slug exists.</span>
              ) : (
                "Used by /wiki commands."
              )
            }
          >
            <Input
              value={s}
              onChange={(e) => (setSlug(slugify(e.target.value)), setSlugTouched(true))}
              className="font-mono"
            />
          </Field>
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Uncategorized</option>
              <CategoryOptions />
            </Select>
          </Field>
          <Field label="Flavor">
            <Select value={flavor} onChange={(e) => setFlavor(e.target.value)}>
              <option value="research">research</option>
              <option value="codebase">codebase</option>
              <option value="notes">notes</option>
            </Select>
          </Field>
          <Field label="Scope">
            <Segmented
              value={scope}
              onChange={setScope}
              options={[
                { v: "global", label: "Global" },
                { v: "project", label: "Project" },
              ]}
            />
          </Field>
        </div>
        <Field
          label="Folder on disk"
          hint={
            rootPath && !absolute ? (
              <span className="text-bad">
                Use an absolute path; Pro Workflow resolves it as-is.
              </span>
            ) : source.mode === "server" && source.server?.writeFiles ? (
              "UI writes wiki/overview.md here."
            ) : (
              "Registered in data.db. Markdown files are written only when UI runs with its server."
            )
          }
        >
          <Input
            value={root}
            onChange={(e) => setRoot(e.target.value)}
            placeholder={suggested || "/Users/you/.pro-workflow/wikis/my-wiki"}
            className="font-mono text-[12px]"
          />
        </Field>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
            className="accent-[var(--accent)]"
          />
          Auto-research: let the research loop expand this wiki on its own
        </label>
      </div>
    </Modal>
  );
}
