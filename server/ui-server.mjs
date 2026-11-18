#!/usr/bin/env node
/**
 * Pro Workflow UI server. Zero dependencies: Node >= 22.13 with the built-in node:sqlite.
 *
 *   GET  /api/health    which database, its size and last-modified time
 *   GET  /api/snapshot  a consistent copy of the live database (VACUUM INTO, includes the WAL)
 *   POST /api/apply     { ops: [{ sql, params }], files: [{ wiki_slug, rel_path, content }] }
 *                       replays the browser's changes inside one transaction, then writes wiki markdown
 *   GET  /*             the built app from ../dist
 *
 * Environment:
 *   PW_DB                 path to data.db                        (default ~/.pro-workflow/data.db)
 *   PORT / HOST           listen address                         (default 4319 / 127.0.0.1)
 *   PW_UI_TOKEN         if set, required as ?token= once or the x-pwui-token header
 *   PW_UI_WRITE_FILES   0 to never write wiki markdown files   (default on)
 *   PW_UI_WIKI_ROOTS    colon-separated folders wiki files may be written under (default $HOME)
 */
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOME = os.homedir();
const expand = (p) => path.resolve(p.replace(/^~(?=$|\/)/, HOME));
const DB_PATH = expand(process.env.PW_DB || "~/.pro-workflow/data.db");
const PORT = Number(process.env.PORT || 4319);
const HOST = process.env.HOST || "127.0.0.1";
const TOKEN = process.env.PW_UI_TOKEN || "";
const WRITE_FILES = process.env.PW_UI_WRITE_FILES !== "0";
const ROOTS = (process.env.PW_UI_WIKI_ROOTS || HOME).split(":").filter(Boolean).map(expand);
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
const VERSION = "1.0.0";

if (!fs.existsSync(DB_PATH)) {
  console.error(
    `[pwui] No database at ${DB_PATH}. Set PW_DB, or run Pro Workflow once to create it.`,
  );
  process.exit(1);
}
const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");

const mtime = () => {
  let m = 0;
  for (const f of [DB_PATH, DB_PATH + "-wal"]) {
    try {
      m = Math.max(m, fs.statSync(f).mtimeMs);
    } catch {}
  }
  return Math.round(m);
};

/** Only plain data statements from the client; no attaching files, pragmas or extensions. */
const ALLOWED = /^\s*(INSERT|UPDATE|DELETE|CREATE (TABLE|INDEX|UNIQUE INDEX) IF NOT EXISTS)\b/i;
const FORBIDDEN = /\b(ATTACH|DETACH|PRAGMA|VACUUM|load_extension|sqlite_master|sqlite_schema)\b/i;

function apply({ ops, files }) {
  if (!Array.isArray(ops)) throw new Error("ops must be an array");
  for (const o of ops) {
    if (typeof o?.sql !== "string" || !ALLOWED.test(o.sql) || FORBIDDEN.test(o.sql))
      throw new Error(`Statement not allowed: ${String(o?.sql).slice(0, 80)}`);
    if (o.params != null && !Array.isArray(o.params)) throw new Error("params must be an array");
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const o of ops) db.prepare(o.sql).run(...(o.params ?? []));
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  const filesWritten = [];
  const fileErrors = [];
  if (WRITE_FILES && Array.isArray(files)) {
    for (const f of files) {
      try {
        const w = db.prepare("SELECT root_path FROM wikis WHERE slug = ?").get(f.wiki_slug);
        if (!w) throw new Error(`unknown wiki ${f.wiki_slug}`);
        const root = expand(w.root_path);
        const abs = path.resolve(root, f.rel_path);
        // Same guard as wiki-cli.js, plus: only under the allowed roots.
        if (!abs.startsWith(root + path.sep))
          throw new Error(`${f.rel_path} escapes the wiki root`);
        if (!ROOTS.some((r) => abs.startsWith(r + path.sep)))
          throw new Error(`${root} is outside PW_UI_WIKI_ROOTS`);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, String(f.content ?? ""));
        filesWritten.push(abs);
      } catch (e) {
        fileErrors.push(`${f.rel_path}: ${e.message}`);
      }
    }
  }
  return { ok: true, applied: ops.length, filesWritten, fileErrors, mtime: mtime() };
}

function snapshot() {
  const tmp = path.join(os.tmpdir(), `pwui-${process.pid}-${Date.now()}.db`);
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  try {
    return fs.readFileSync(tmp);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
};
function serveStatic(req, res) {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = path.join(DIST, path.normalize(url).replace(/^(\.\.[/\\])+/, ""));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
    file = path.join(DIST, "index.html");
  if (!fs.existsSync(file)) {
    res.writeHead(503, { "content-type": "text/plain" });
    return res.end("The app is not built yet. Run `pnpm build`, then restart the server.");
  }
  const ext = path.extname(file);
  res.writeHead(200, {
    "content-type": MIME[ext] || "application/octet-stream",
    "cache-control": file.includes(`${path.sep}assets${path.sep}`)
      ? "public, max-age=31536000, immutable"
      : "no-cache",
  });
  fs.createReadStream(file).pipe(res);
}

const json = (res, code, body) => {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};
const readBody = (req, limit = 25 * 1024 * 1024) =>
  new Promise((ok, no) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) (no(new Error("Request too large")), req.destroy());
      else chunks.push(c);
    });
    req.on("end", () => ok(Buffer.concat(chunks).toString("utf8")));
    req.on("error", no);
  });

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith("/api/")) return serveStatic(req, res);
  if (TOKEN && req.headers["x-pwui-token"] !== TOKEN && url.searchParams.get("token") !== TOKEN)
    return json(res, 401, { ok: false, error: "Missing or wrong token" });
  try {
    if (req.method === "GET" && url.pathname === "/api/health") {
      return json(res, 200, {
        ok: true,
        service: "pro-workflow-ui",
        version: VERSION,
        db: DB_PATH.replace(HOME, "~"),
        home: HOME,
        size: fs.statSync(DB_PATH).size,
        mtime: mtime(),
        writeFiles: WRITE_FILES,
      });
    }
    if (req.method === "GET" && url.pathname === "/api/snapshot") {
      const buf = snapshot();
      res.writeHead(200, {
        "content-type": "application/octet-stream",
        "content-length": buf.length,
        "cache-control": "no-store",
      });
      return res.end(buf);
    }
    if (req.method === "POST" && url.pathname === "/api/apply") {
      if (!String(req.headers["content-type"]).includes("application/json"))
        return json(res, 415, { ok: false, error: "Expected JSON" });
      const r = apply(JSON.parse(await readBody(req)));
      if (r.applied)
        console.log(
          `[pwui] applied ${r.applied} change(s)${r.filesWritten.length ? `, wrote ${r.filesWritten.length} file(s)` : ""}`,
        );
      return json(res, 200, r);
    }
    json(res, 404, { ok: false, error: "Not found" });
  } catch (e) {
    console.warn("[pwui]", e.message);
    json(res, 400, { ok: false, error: e.message });
  }
}).listen(PORT, HOST, () => {
  console.log(
    `[pwui] Pro Workflow UI on http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`,
  );
  console.log(`[pwui] database ${DB_PATH}${WRITE_FILES ? "" : " (markdown writes off)"}`);
});

for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => (db.close(), process.exit(0)));
