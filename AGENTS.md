# Pro Workflow UI

React 19 + Vite 8 + Tailwind CSS v4 single-page app, served by a zero-dependency Node server (`server/ui-server.mjs`) that reads and writes `~/.pro-workflow/data.db`.

## Running it

- **Docker (how it normally runs):** `docker compose up -d --build`, then http://localhost:59123. Rebuild the image after source changes; there is no hot reload in the container.
- **Local, live data:** `npm start` (build + serve on http://127.0.0.1:4319).
- **Frontend dev with hot reload:** `PW_UI_API=http://127.0.0.1:4319 npm run dev` (port 8443), with a UI server running.

## Project structure

- `src/main.tsx` - entrypoint; imports `src/index.css` and mounts `src/App.tsx`
- `src/App.tsx` - app shell: header, tabs, routing between views
- `src/lib/route.ts` - hash router (`#/board`, `#/wikis/...`); add new views to `View` and `VIEWS`
- `src/views/` - one file per tab
- `src/lib/model.ts` - typed queries and write operations (each returns SQL ops)
- `src/store.tsx` - loading, change journal, autosave, server sync
- `server/ui-server.mjs` - the optional server
- `media/` - screenshots used by the README (`screen-1.png` … `screen-4.png`)

## Styling

Tailwind CSS v4 through `@tailwindcss/vite`; no Tailwind or PostCSS config file. Theme tokens and global styles live in `src/index.css`. Put element defaults (`body`, headings, `button`) inside `@layer base { ... }` so utility classes still override them.

## Tooling

Node 26 (`.tool-versions`, `.mise.toml`; the Dockerfile uses `node:26-alpine`). npm with `package-lock.json`. Format with `npm run format` (oxfmt).
