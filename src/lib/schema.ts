/**
 * Pro Workflow's own tables (from rohitg00/pro-workflow src/db/schema.sql), minus the FTS5
 * virtual tables, which the browser SQLite build cannot create. Only used to build example data.
 */
export const PW_SCHEMA = `
CREATE TABLE IF NOT EXISTS learnings(id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT DEFAULT (datetime('now')),project TEXT,category TEXT NOT NULL,rule TEXT NOT NULL,mistake TEXT,correction TEXT,times_applied INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,project TEXT,started_at TEXT DEFAULT (datetime('now')),ended_at TEXT,edit_count INTEGER DEFAULT 0,corrections_count INTEGER DEFAULT 0,prompts_count INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS wikis(slug TEXT PRIMARY KEY,title TEXT NOT NULL,flavor TEXT NOT NULL DEFAULT 'research',root_path TEXT NOT NULL,scope TEXT NOT NULL DEFAULT 'global',auto_research INTEGER NOT NULL DEFAULT 0,private INTEGER NOT NULL DEFAULT 0,created_at TEXT DEFAULT (datetime('now')),updated_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS wiki_pages(id INTEGER PRIMARY KEY AUTOINCREMENT,wiki_slug TEXT NOT NULL REFERENCES wikis(slug) ON DELETE CASCADE,rel_path TEXT NOT NULL,title TEXT NOT NULL,summary TEXT,content TEXT,page_type TEXT,content_hash TEXT,updated_at TEXT DEFAULT (datetime('now')),UNIQUE(wiki_slug,rel_path));
CREATE TABLE IF NOT EXISTS wiki_sources(id INTEGER PRIMARY KEY AUTOINCREMENT,wiki_slug TEXT NOT NULL REFERENCES wikis(slug) ON DELETE CASCADE,url TEXT,title TEXT,fetched_at TEXT DEFAULT (datetime('now')),content_hash TEXT,fetcher TEXT,UNIQUE(wiki_slug,content_hash));
CREATE TABLE IF NOT EXISTS wiki_claims(id INTEGER PRIMARY KEY AUTOINCREMENT,page_id INTEGER NOT NULL REFERENCES wiki_pages(id) ON DELETE CASCADE,source_id INTEGER REFERENCES wiki_sources(id) ON DELETE SET NULL,text TEXT NOT NULL,confidence REAL DEFAULT 0.8,last_verified_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS wiki_seeds(id INTEGER PRIMARY KEY AUTOINCREMENT,wiki_slug TEXT NOT NULL REFERENCES wikis(slug) ON DELETE CASCADE,query TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',parent_id INTEGER REFERENCES wiki_seeds(id) ON DELETE SET NULL,depth INTEGER NOT NULL DEFAULT 0,created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS learnings_wiki(learning_id INTEGER PRIMARY KEY REFERENCES learnings(id) ON DELETE CASCADE,wiki_slug TEXT NOT NULL REFERENCES wikis(slug) ON DELETE CASCADE);
`;

export const UI_SCHEMA_VERSION = 4;

/**
 * UI's own tables. Everything is prefixed pwui_ so it never collides with Pro Workflow,
 * and ids are random text so changes replay safely onto a live database.
 */
export const UI_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pwui_meta(key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS pwui_categories(id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT 'teal', parent_id TEXT REFERENCES pwui_categories(id) ON DELETE SET NULL, position REAL NOT NULL DEFAULT 0, created_at TEXT DEFAULT (datetime('now')))`,
  `CREATE TABLE IF NOT EXISTS pwui_columns(id TEXT PRIMARY KEY, name TEXT NOT NULL, position REAL NOT NULL DEFAULT 0, wip_limit INTEGER, is_done INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS pwui_tasks(id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT, column_id TEXT REFERENCES pwui_columns(id) ON DELETE SET NULL, category_id TEXT REFERENCES pwui_categories(id) ON DELETE SET NULL, priority INTEGER NOT NULL DEFAULT 2, project TEXT, wiki_slug TEXT, learning_id INTEGER, due_at TEXT, position REAL NOT NULL DEFAULT 0, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')), completed_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_pwui_tasks_column ON pwui_tasks(column_id, position)`,
  `CREATE TABLE IF NOT EXISTS pwui_wiki_categories(wiki_slug TEXT PRIMARY KEY, category_id TEXT REFERENCES pwui_categories(id) ON DELETE CASCADE, position REAL NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS pwui_commands(id TEXT PRIMARY KEY, grp TEXT NOT NULL DEFAULT 'General', place TEXT NOT NULL DEFAULT 'laptop', what TEXT NOT NULL, cmd TEXT NOT NULL, position REAL NOT NULL DEFAULT 0)`,
  // v2: board categories on rules and commands. Link tables, so Pro Workflow's own
  // learnings table (and the category column the [LEARN] hook writes) stays untouched.
  `CREATE TABLE IF NOT EXISTS pwui_learning_categories(learning_id INTEGER PRIMARY KEY, category_id TEXT REFERENCES pwui_categories(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS pwui_command_categories(command_id TEXT PRIMARY KEY REFERENCES pwui_commands(id) ON DELETE CASCADE, category_id TEXT REFERENCES pwui_categories(id) ON DELETE CASCADE)`,
  // v3: categories for projects. The session hooks only record a project name, so a
  // session's category is its project's; assign a project once and every session follows.
  `CREATE TABLE IF NOT EXISTS pwui_project_categories(project TEXT PRIMARY KEY, category_id TEXT REFERENCES pwui_categories(id) ON DELETE CASCADE)`,
  // v4: a project on wikis (the wikis table has none), so a wiki can take its project's
  // category like rules, sessions and tasks do.
  `CREATE TABLE IF NOT EXISTS pwui_wiki_projects(wiki_slug TEXT PRIMARY KEY, project TEXT NOT NULL)`,
];

export const DEFAULT_COLUMNS: [string, string, number][] = [
  ["col-backlog", "Backlog", 0],
  ["col-next", "Up next", 0],
  ["col-doing", "In progress", 0],
  ["col-review", "Review", 0],
  ["col-done", "Done", 1],
];

export const DEFAULT_COMMANDS: [string, string, string, string][] = [
  [
    "Pro Workflow",
    "laptop",
    "Search learnings with FTS5 (change the MATCH words)",
    `sqlite3 -box ~/.pro-workflow/data.db "
  SELECT l.category, l.rule, l.mistake, l.correction
    FROM learnings_fts f JOIN learnings l ON l.id = f.rowid
   WHERE learnings_fts MATCH 'deploy OR test'
   ORDER BY bm25(learnings_fts) LIMIT 10;"`,
  ],
  [
    "Pro Workflow",
    "laptop",
    "Today's learnings",
    `sqlite3 -box ~/.pro-workflow/data.db "SELECT id, category, substr(rule,1,100) AS rule FROM learnings WHERE created_at >= date('now') ORDER BY id DESC;"`,
  ],
  [
    "Pro Workflow",
    "laptop",
    "Rebuild the search indexes (run after saving a file edited in the browser)",
    `sqlite3 ~/.pro-workflow/data.db "INSERT INTO learnings_fts(learnings_fts) VALUES('rebuild'); INSERT INTO wiki_pages_fts(wiki_pages_fts) VALUES('rebuild');"`,
  ],
  [
    "Pro Workflow",
    "laptop",
    "Fold the write-ahead log into data.db before opening it in the browser",
    `sqlite3 ~/.pro-workflow/data.db "PRAGMA wal_checkpoint(TRUNCATE);"`,
  ],
  [
    "UI",
    "laptop",
    "Run UI against your live data.db in a container",
    `docker compose up -d --build   # then open http://localhost:4319`,
  ],
];
