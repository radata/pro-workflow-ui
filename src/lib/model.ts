import type { SqlValue } from "sql.js";
import type { UIDB, FileWrite, Op } from "./db";
import { extractSummary, extractTitle, inferType, nowSql, uid } from "./format";

export type Category = {
  id: string;
  name: string;
  color: string;
  parent_id: string | null;
  position: number;
};
export type Column = {
  id: string;
  name: string;
  position: number;
  wip_limit: number | null;
  is_done: number;
};
export type Task = {
  id: string;
  title: string;
  body: string | null;
  column_id: string | null;
  category_id: string | null;
  priority: number;
  project: string | null;
  wiki_slug: string | null;
  learning_id: number | null;
  due_at: string | null;
  position: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};
export type Wiki = {
  slug: string;
  title: string;
  flavor: string;
  root_path: string;
  scope: string;
  auto_research: number;
  private: number;
  created_at: string;
  updated_at: string;
};
export type Page = {
  id: number;
  wiki_slug: string;
  rel_path: string;
  title: string;
  summary: string | null;
  content: string | Uint8Array | null;
  page_type: string | null;
  updated_at: string;
};
export type Learning = {
  id: number;
  created_at: string;
  project: string | null;
  category: string;
  rule: string;
  mistake: string | null;
  correction: string | null;
  times_applied: number;
};
export type Session = {
  id: string;
  project: string | null;
  started_at: string;
  ended_at: string | null;
  edit_count: number;
  corrections_count: number;
  prompts_count: number;
};
export type Command = {
  id: string;
  grp: string;
  place: string;
  what: string;
  cmd: string;
  position: number;
};

export const COLORS: Record<string, string> = {
  teal: "#1f9aa3",
  blue: "#3b7fc4",
  violet: "#8b6fd1",
  rose: "#d0607a",
  ochre: "#c98a2b",
  green: "#3f9a56",
  slate: "#7a8794",
};
export const colorOf = (c?: string | null) => COLORS[c ?? ""] ?? COLORS.slate;
export const PRIORITIES = [
  { v: 0, label: "Low" },
  { v: 1, label: "Normal" },
  { v: 2, label: "High" },
  { v: 3, label: "Urgent" },
];

/* ---------- reads ---------- */
/** item id -> category id, from one of the pwui_*_categories link tables. */
const links = (d: UIDB, table: string, key: string): Record<string, string> =>
  d.has(table)
    ? Object.fromEntries(
        d
          .all<{ k: string | number; c: string }>(
            `SELECT ${key} k, category_id c FROM ${table} WHERE category_id IS NOT NULL`,
          )
          .map((r) => [String(r.k), r.c]),
      )
    : {};

export const q = {
  categories: (d: UIDB) =>
    d.has("pwui_categories")
      ? d.all<Category>("SELECT * FROM pwui_categories ORDER BY position, name")
      : [],
  columns: (d: UIDB) =>
    d.has("pwui_columns")
      ? d.all<Column>("SELECT * FROM pwui_columns ORDER BY position, name")
      : [],
  tasks: (d: UIDB) =>
    d.has("pwui_tasks")
      ? d.all<Task>("SELECT * FROM pwui_tasks ORDER BY position, created_at")
      : [],
  wikis: (d: UIDB) =>
    d.has("wikis") ? d.all<Wiki>("SELECT * FROM wikis ORDER BY updated_at DESC") : [],
  wikiCats: (d: UIDB) =>
    d.has("pwui_wiki_categories")
      ? Object.fromEntries(
          d
            .all<{ wiki_slug: string; category_id: string }>(
              "SELECT wiki_slug, category_id FROM pwui_wiki_categories",
            )
            .map((r) => [r.wiki_slug, r.category_id]),
        )
      : ({} as Record<string, string>),
  learningCats: (d: UIDB) => links(d, "pwui_learning_categories", "learning_id"),
  commandCats: (d: UIDB) => links(d, "pwui_command_categories", "command_id"),
  projectCats: (d: UIDB) => links(d, "pwui_project_categories", "project"),
  /** wiki slug -> project name. */
  wikiProjects: (d: UIDB) =>
    d.has("pwui_wiki_projects")
      ? (Object.fromEntries(
          d
            .all<{ k: string; p: string }>("SELECT wiki_slug k, project p FROM pwui_wiki_projects")
            .map((r) => [r.k, r.p]),
        ) as Record<string, string>)
      : ({} as Record<string, string>),
  learnings: (d: UIDB) =>
    d.has("learnings")
      ? d.all<Learning>("SELECT * FROM learnings ORDER BY created_at DESC, id DESC")
      : [],
  sessions: (d: UIDB) =>
    d.has("sessions")
      ? d.all<Session>("SELECT * FROM sessions WHERE started_at IS NOT NULL ORDER BY started_at")
      : [],
  commands: (d: UIDB) =>
    d.has("pwui_commands")
      ? d.all<Command>("SELECT * FROM pwui_commands ORDER BY position, grp")
      : [],
  projects: (d: UIDB) => {
    const parts: string[] = [];
    if (d.has("learnings")) parts.push("SELECT project p FROM learnings");
    if (d.has("sessions")) parts.push("SELECT project p FROM sessions");
    if (d.has("pwui_tasks")) parts.push("SELECT project p FROM pwui_tasks");
    if (d.has("pwui_wiki_projects")) parts.push("SELECT project p FROM pwui_wiki_projects");
    if (d.has("pwui_project_categories"))
      parts.push("SELECT project p FROM pwui_project_categories");
    if (!parts.length) return [];
    return d
      .all<{ p: string }>(
        `SELECT DISTINCT p FROM (${parts.join(" UNION ")}) WHERE p IS NOT NULL AND p <> '' ORDER BY 1`,
      )
      .map((r) => r.p);
  },
};

/**
 * The one rule for an item's category: the category set on the item itself, else the
 * category its project is mapped to. Explicit always wins, so nothing already filed moves.
 */
export const effectiveCat = (
  explicit: string | null | undefined,
  project: string | null | undefined,
  projectCats: Record<string, string>,
): string | null => explicit || (project ? projectCats[project] : undefined) || null;

/* ---------- category tree helpers ---------- */
export type CatNode = Category & { children: CatNode[]; depth: number };
export function buildTree(cats: Category[]): CatNode[] {
  const byId = new Map<string, CatNode>(cats.map((c) => [c.id, { ...c, children: [], depth: 0 }]));
  const roots: CatNode[] = [];
  for (const n of byId.values()) {
    const p = n.parent_id ? byId.get(n.parent_id) : undefined;
    if (p) p.children.push(n);
    else roots.push(n);
  }
  const sort = (a: CatNode[], depth: number) => {
    a.sort((x, y) => x.position - y.position || x.name.localeCompare(y.name));
    a.forEach((n) => {
      n.depth = depth;
      sort(n.children, depth + 1);
    });
  };
  sort(roots, 0);
  return roots;
}
export const flatten = (nodes: CatNode[]): CatNode[] =>
  nodes.flatMap((n) => [n, ...flatten(n.children)]);
export function descendants(cats: Category[], id: string) {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of cats)
      if (c.parent_id && out.has(c.parent_id) && !out.has(c.id)) (out.add(c.id), (grew = true));
  }
  return out;
}
export function catPath(cats: Category[], id: string | null | undefined) {
  const byId = new Map(cats.map((c) => [c.id, c]));
  const path: Category[] = [];
  let cur = id ? byId.get(id) : undefined;
  while (cur && path.length < 20) {
    path.unshift(cur);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return path;
}

/** Position between two neighbours (fractional indexing). */
export const between = (a?: number, b?: number) =>
  a == null && b == null ? 0 : a == null ? b! - 1 : b == null ? a + 1 : (a + b) / 2;

/* ---------- writes (each returns ops so they can be journaled) ---------- */
const set = (
  table: string,
  key: string,
  id: SqlValue,
  patch: Record<string, SqlValue>,
  touch = false,
): Op => {
  const keys = Object.keys(patch);
  return {
    sql: `UPDATE ${table} SET ${keys.map((k) => `${k}=?`).join(",")}${touch ? ",updated_at=datetime('now')" : ""} WHERE ${key}=?`,
    params: [...keys.map((k) => patch[k]), id],
  };
};

export const cat = {
  create: (
    name: string,
    color: string,
    parent_id: string | null,
    position: number,
  ): [Op, string] => {
    const id = uid("cat-");
    return [
      {
        sql: "INSERT INTO pwui_categories(id,name,color,parent_id,position) VALUES(?,?,?,?,?)",
        params: [id, name, color, parent_id, position],
      },
      id,
    ];
  },
  update: (
    id: string,
    patch: Partial<Pick<Category, "name" | "color" | "parent_id" | "position">>,
  ) => [set("pwui_categories", "id", id, patch)],
  /** Children, tasks, wikis, rules and commands move up to the parent instead of disappearing. */
  remove: (c: Category): Op[] => [
    {
      sql: "UPDATE pwui_categories SET parent_id=? WHERE parent_id=?",
      params: [c.parent_id, c.id],
    },
    { sql: "UPDATE pwui_tasks SET category_id=? WHERE category_id=?", params: [c.parent_id, c.id] },
    ...LINK_TABLES.map((t) =>
      c.parent_id
        ? { sql: `UPDATE ${t} SET category_id=? WHERE category_id=?`, params: [c.parent_id, c.id] }
        : { sql: `DELETE FROM ${t} WHERE category_id=?`, params: [c.id] },
    ),
    { sql: "DELETE FROM pwui_categories WHERE id=?", params: [c.id] },
  ],
};

const LINK_TABLES = [
  "pwui_wiki_categories",
  "pwui_learning_categories",
  "pwui_command_categories",
  "pwui_project_categories",
] as const;

/** Put one item in a category (or take it out with null). Same shape as wikiCat. */
const linkCat = (table: string, key: string, id: SqlValue, category_id: string | null): Op[] =>
  category_id
    ? [
        {
          sql: `INSERT INTO ${table}(${key},category_id) VALUES(?,?) ON CONFLICT(${key}) DO UPDATE SET category_id=excluded.category_id`,
          params: [id, category_id],
        },
      ]
    : [{ sql: `DELETE FROM ${table} WHERE ${key}=?`, params: [id] }];
export const learningCat = (id: number, category_id: string | null) =>
  linkCat("pwui_learning_categories", "learning_id", id, category_id);
export const commandCat = (id: string, category_id: string | null) =>
  linkCat("pwui_command_categories", "command_id", id, category_id);
export const projectCat = (project: string, category_id: string | null) =>
  linkCat("pwui_project_categories", "project", project, category_id);
export const wikiProject = (slug: string, project: string | null): Op[] =>
  project
    ? [
        {
          sql: "INSERT INTO pwui_wiki_projects(wiki_slug,project) VALUES(?,?) ON CONFLICT(wiki_slug) DO UPDATE SET project=excluded.project",
          params: [slug, project],
        },
      ]
    : [{ sql: "DELETE FROM pwui_wiki_projects WHERE wiki_slug=?", params: [slug] }];

export const task = {
  create: (t: Partial<Task> & { title: string }): [Op, string] => {
    const id = uid("task-");
    return [
      {
        sql: "INSERT INTO pwui_tasks(id,title,body,column_id,category_id,priority,project,wiki_slug,learning_id,due_at,position) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        params: [
          id,
          t.title,
          t.body ?? null,
          t.column_id ?? null,
          t.category_id ?? null,
          t.priority ?? 1,
          t.project ?? null,
          t.wiki_slug ?? null,
          t.learning_id ?? null,
          t.due_at ?? null,
          t.position ?? 0,
        ],
      },
      id,
    ];
  },
  update: (id: string, patch: Partial<Task>) => [
    set("pwui_tasks", "id", id, patch as Record<string, SqlValue>, true),
  ],
  move: (id: string, column: Column, position: number): Op[] => [
    {
      sql: `UPDATE pwui_tasks SET column_id=?, position=?, updated_at=datetime('now'), completed_at=CASE WHEN ?=1 THEN coalesce(completed_at, datetime('now')) ELSE NULL END WHERE id=?`,
      params: [column.id, position, column.is_done ? 1 : 0, id],
    },
  ],
  reorder: (id: string, position: number): Op[] => [
    { sql: "UPDATE pwui_tasks SET position=? WHERE id=?", params: [position, id] },
  ],
  remove: (id: string): Op[] => [{ sql: "DELETE FROM pwui_tasks WHERE id=?", params: [id] }],
};

export const col = {
  create: (name: string, position: number): Op[] => [
    {
      sql: "INSERT INTO pwui_columns(id,name,position) VALUES(?,?,?)",
      params: [uid("col-"), name, position],
    },
  ],
  update: (id: string, patch: Partial<Column>) => [
    set("pwui_columns", "id", id, patch as Record<string, SqlValue>),
  ],
  remove: (id: string, moveTo: string | null): Op[] => [
    { sql: "UPDATE pwui_tasks SET column_id=? WHERE column_id=?", params: [moveTo, id] },
    { sql: "DELETE FROM pwui_columns WHERE id=?", params: [id] },
  ],
};

export const wikiCat = (slug: string, category_id: string | null): Op[] =>
  category_id
    ? [
        {
          sql: "INSERT INTO pwui_wiki_categories(wiki_slug,category_id) VALUES(?,?) ON CONFLICT(wiki_slug) DO UPDATE SET category_id=excluded.category_id",
          params: [slug, category_id],
        },
      ]
    : [{ sql: "DELETE FROM pwui_wiki_categories WHERE wiki_slug=?", params: [slug] }];

export async function sha256(s: string) {
  if (!crypto.subtle) return null;
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Upsert a page exactly the way `wiki-cli.js page` would, and ask the server to write the file. */
export async function pageSave(
  w: Wiki,
  rel_path: string,
  content: string,
): Promise<{ ops: Op[]; files: FileWrite[] }> {
  const title = extractTitle(content) || rel_path.split("/").pop()!.replace(/\.md$/, "");
  const ops: Op[] = [
    {
      sql: `INSERT INTO wiki_pages(wiki_slug,rel_path,title,summary,content,page_type,content_hash,updated_at) VALUES(?,?,?,?,?,?,?,datetime('now'))
            ON CONFLICT(wiki_slug,rel_path) DO UPDATE SET title=excluded.title,summary=excluded.summary,content=excluded.content,page_type=excluded.page_type,content_hash=excluded.content_hash,updated_at=excluded.updated_at`,
      params: [
        w.slug,
        rel_path,
        title,
        extractSummary(content),
        content,
        inferType(rel_path),
        await sha256(content),
      ],
    },
    { sql: "UPDATE wikis SET updated_at=datetime('now') WHERE slug=?", params: [w.slug] },
  ];
  return { ops, files: [{ wiki_slug: w.slug, rel_path, content }] };
}

export const learning = {
  create: (l: Omit<Learning, "id" | "created_at" | "times_applied">): Op[] => [
    {
      sql: "INSERT INTO learnings(created_at,project,category,rule,mistake,correction,times_applied) VALUES(?,?,?,?,?,?,0)",
      params: [nowSql(), l.project, l.category, l.rule, l.mistake, l.correction],
    },
  ],
  update: (id: number, patch: Partial<Learning>) => [
    set("learnings", "id", id, patch as Record<string, SqlValue>),
  ],
  remove: (id: number, hasScope: boolean): Op[] => [
    ...(hasScope ? [{ sql: "DELETE FROM learnings_wiki WHERE learning_id=?", params: [id] }] : []),
    { sql: "DELETE FROM pwui_learning_categories WHERE learning_id=?", params: [id] },
    { sql: "UPDATE pwui_tasks SET learning_id=NULL WHERE learning_id=?", params: [id] },
    { sql: "DELETE FROM learnings WHERE id=?", params: [id] },
  ],
  scope: (id: number, slug: string | null): Op[] =>
    slug
      ? [
          {
            sql: "INSERT INTO learnings_wiki(learning_id,wiki_slug) VALUES(?,?) ON CONFLICT(learning_id) DO UPDATE SET wiki_slug=excluded.wiki_slug",
            params: [id, slug],
          },
        ]
      : [{ sql: "DELETE FROM learnings_wiki WHERE learning_id=?", params: [id] }],
};

export const seed = {
  create: (slug: string, query: string, parent_id: number | null, depth: number): Op[] => [
    {
      sql: "INSERT INTO wiki_seeds(wiki_slug,query,status,parent_id,depth,created_at) VALUES(?,?,'pending',?,?,?)",
      params: [slug, query, parent_id, depth, nowSql()],
    },
  ],
  status: (id: number, status: string): Op[] => [
    { sql: "UPDATE wiki_seeds SET status=? WHERE id=?", params: [status, id] },
  ],
  remove: (id: number): Op[] => [
    { sql: "UPDATE wiki_seeds SET parent_id=NULL WHERE parent_id=?", params: [id] },
    { sql: "DELETE FROM wiki_seeds WHERE id=?", params: [id] },
  ],
};

export const command = {
  create: (c: Omit<Command, "id">): Op[] => [
    {
      sql: "INSERT INTO pwui_commands(id,grp,place,what,cmd,position) VALUES(?,?,?,?,?,?)",
      params: [uid("cmd-"), c.grp, c.place, c.what, c.cmd, c.position],
    },
  ],
  update: (id: string, patch: Partial<Command>) => [
    set("pwui_commands", "id", id, patch as Record<string, SqlValue>),
  ],
  remove: (id: string): Op[] => [
    { sql: "DELETE FROM pwui_command_categories WHERE command_id=?", params: [id] },
    { sql: "DELETE FROM pwui_commands WHERE id=?", params: [id] },
  ],
};
