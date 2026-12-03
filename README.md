# Pro Workflow UI

A web UI for [Pro Workflow](https://github.com/rohitg00/pro-workflow)'s memory file, `~/.pro-workflow/data.db`.

Pro Workflow stores everything Claude Code learns in one SQLite file: approved **rules**, **session** stats, and research **wikis**. UI turns that file into a working surface:

- **Board**: a kanban for your own tasks, with columns, WIP limits, priorities, due dates, markdown notes with checklists, and links to wikis and rules. A task linked to a wiki can be queued as a research question for `/wiki research`.
- **Categories**: one nested tree shared by tasks and wikis. Drag cards or wikis onto a category, and drag categories onto each other to nest them.
- **Wikis**: a library grouped by category, plus a reader with an index, link resolution (`[text](path.md)` and `[[Title]]`), backlinks, claims with confidence, sources, and the research-question tree. Pages can be edited or created, and new wikis registered.
- **Rules**: add, edit, delete and scope the rules Claude loads each session.
- **Overview and Sessions**: is Claude learning? Corrections per session over time, rules per week, and what's due.
- **Commands**: your shell snippets, stored in the database instead of in code.
- **Search everywhere** with <kbd>⌘K</kbd> / <kbd>Ctrl K</kbd>, and type there to create a task. Light and dark themes.

## Screenshots

| | |
| --- | --- |
| ![Overview](media/screen-1.png) | ![Board](media/screen-2.png) |
| **Overview**: is Claude learning? | **Board**: tasks in nested categories |
| ![Wikis](media/screen-3.png) | ![Help](media/screen-4.png) |
| **Wikis**: reader with index, claims and backlinks | **Help**: run modes and what the words mean |

## Run it

Requires Node ≥ 22.13 (npm comes with it). Developed on Node 26.13.1 (pinned in `.tool-versions` for asdf and `.mise.toml`); the container follows the `node:26-alpine` major tag.

### 1. In the browser (no server)

```sh
npm ci
npm run dev
```

Click **Open data.db** or drop the file on the page. The file is read in your browser and never uploaded. Edits autosave to the browser; **Download** exports the updated file. In Chrome and Edge, **Save** writes back to the file you opened.

Browser SQLite has no FTS5, so UI pauses Pro Workflow's search-index triggers in memory and restores them on export. After saving a file you edited in the browser, rebuild the indexes once (UI shows the command):

```sh
sqlite3 ~/.pro-workflow/data.db "INSERT INTO learnings_fts(learnings_fts) VALUES('rebuild'); INSERT INTO wiki_pages_fts(wiki_pages_fts) VALUES('rebuild');"
```

Only write the file back when no Claude Code session is running.

### 2. Live, next to your data (recommended)

```sh
npm ci
npm start           # builds, then serves on http://127.0.0.1:4319
```

The bundled server (`server/ui-server.mjs`, zero dependencies, Node's built-in `node:sqlite`) reads a consistent snapshot of the live database and replays each change you make inside a transaction, so:

- Pro Workflow's FTS triggers fire normally, and the write-ahead log stays intact while Claude Code is running.
- Wiki page edits are also written to the markdown files under the wiki's `root_path`, so `wiki-cli reindex` agrees with what you see.
- The page refreshes itself when Claude Code adds rules or sessions.

You can keep a checkout anywhere, including inside `~/.pro-workflow/web`.

| Variable | Default | |
| --- | --- | --- |
| `PW_DB` | `~/.pro-workflow/data.db` | database to serve |
| `PORT`, `HOST` | `4319`, `127.0.0.1` | listen address |
| `PW_UI_TOKEN` | unset | if set, open UI once with `?token=…` |
| `PW_UI_WRITE_FILES` | `1` | `0` to never write markdown files |
| `PW_UI_WIKI_ROOTS` | `$HOME` | colon-separated folders wiki files may be written under |

For frontend work against a running server: `PW_UI_API=http://127.0.0.1:4319 npm run dev`.

### 3. In a container

```sh
docker compose up -d --build     # http://localhost:59123
```

`~/.pro-workflow` is mounted at the same absolute path as on the host, because Pro Workflow stores absolute wiki paths. To edit project wikis that live inside repos, add those folders as volumes (same path on both sides) and list them in `PW_UI_WIKI_ROOTS`.

## What UI adds to data.db

Only tables prefixed `pwui_`: `pwui_categories`, `pwui_columns`, `pwui_tasks`, `pwui_commands`, the category links `pwui_wiki_categories`, `pwui_learning_categories` and `pwui_command_categories`, and `pwui_meta` (schema version). Pro Workflow ignores them. Changes to rules, wiki pages and research questions go into Pro Workflow's own tables, written the same way its CLI writes them (the title and summary come from the first `#` heading and paragraph, and `content_hash` is a SHA-256).

## Security

The server binds to `127.0.0.1` by default and accepts only `INSERT`, `UPDATE`, `DELETE` and `CREATE … IF NOT EXISTS` statements; `ATTACH`, `PRAGMA` and extension loading are refused. Markdown writes must stay inside the wiki's root and inside `PW_UI_WIKI_ROOTS`. Don't expose it to a network you don't trust without setting `PW_UI_TOKEN`.

## Development

```
src/lib/db.ts         sql.js wrapper, FTS trigger handling, pwui_* migrations
src/lib/model.ts      typed queries and the write operations (each returns SQL ops)
src/store.tsx         loading, the change journal, autosave, server sync, live refresh
src/views/            Overview, Board, TaskDrawer, Wikis, WikiDetail, Rules, Sessions, Commands, Help
server/               the optional zero-dependency server
```

Every change is a list of `{ sql, params }` ops. They're applied to the in-browser database right away, so the UI never waits, and in server mode they're queued and replayed onto the real file.

## License

[MIT](LICENSE)
