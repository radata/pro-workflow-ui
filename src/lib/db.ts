import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { DEFAULT_COLUMNS, DEFAULT_COMMANDS, UI_SCHEMA, UI_SCHEMA_VERSION } from "./schema";

let SQLp: Promise<SqlJsStatic> | null = null;
export const getSQL = () => (SQLp ??= initSqlJs({ locateFile: () => wasmUrl }));

export type Row = Record<string, SqlValue>;
export type Op = { sql: string; params?: SqlValue[] };
/** A markdown file the server should write next to the index row (wiki pages). */
export type FileWrite = { wiki_slug: string; rel_path: string; content: string };

/**
 * Thin wrapper over a sql.js database.
 *
 * Pro Workflow keeps FTS5 indexes in sync with triggers. The browser build of SQLite has no FTS5,
 * so those triggers would make every write fail. We lift them out while the file is in memory and
 * put them back verbatim on export, so the saved file keeps its schema intact.
 */
export class UIDB {
  tables = new Set<string>();
  private suspended: { name: string; sql: string }[] = [];

  constructor(public db: Database) {
    this.db.run("PRAGMA foreign_keys = ON");
    this.suspendFtsTriggers();
    this.refresh();
  }

  static async fromBytes(bytes?: Uint8Array) {
    const SQL = await getSQL();
    const db = new SQL.Database(bytes);
    db.exec("SELECT count(*) FROM sqlite_master");
    return new UIDB(db);
  }

  refresh() {
    this.tables = new Set(
      this.all<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type IN ('table','view')",
      ).map((r) => r.name),
    );
  }
  has = (t: string) => this.tables.has(t);
  get ftsTriggersSuspended() {
    return this.suspended.length > 0;
  }

  all<T = Row>(sql: string, params?: SqlValue[]): T[] {
    try {
      const st = this.db.prepare(sql);
      if (params) st.bind(params);
      const out: T[] = [];
      while (st.step()) out.push(st.getAsObject() as T);
      st.free();
      return out;
    } catch (e) {
      console.warn("[pwui] query failed", sql, e);
      return [];
    }
  }
  get<T = Row>(sql: string, params?: SqlValue[]): T | undefined {
    return this.all<T>(sql, params)[0];
  }
  count(table: string, where = "", params?: SqlValue[]) {
    if (!this.has(table)) return 0;
    return Number(
      this.get<{ n: number }>(`SELECT count(*) n FROM ${table} ${where}`, params)?.n ?? 0,
    );
  }

  /** Runs ops atomically; throws (and rolls back) if any fails. */
  apply(ops: Op[]) {
    this.db.run("SAVEPOINT pwui_apply");
    try {
      for (const op of ops) this.db.run(op.sql, op.params ?? []);
      this.db.run("RELEASE pwui_apply");
    } catch (e) {
      this.db.run("ROLLBACK TO pwui_apply");
      this.db.run("RELEASE pwui_apply");
      throw e;
    }
    if (ops.some((o) => /^\s*(CREATE|DROP|ALTER)/i.test(o.sql))) this.refresh();
  }

  private suspendFtsTriggers() {
    const fts = this.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND lower(sql) LIKE '%using fts5%'",
    ).map((r) => r.name.toLowerCase());
    if (!fts.length) return;
    const triggers = this.all<{ name: string; sql: string }>(
      "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL",
    ).filter((t) => fts.some((f) => t.sql.toLowerCase().includes(f)));
    for (const t of triggers) this.db.run(`DROP TRIGGER IF EXISTS "${t.name.replace(/"/g, '""')}"`);
    this.suspended = triggers;
  }

  /** Bytes of a valid Pro Workflow database, with the FTS triggers restored. */
  export(): Uint8Array {
    for (const t of this.suspended) this.db.run(t.sql);
    try {
      return this.db.export();
    } finally {
      for (const t of this.suspended)
        this.db.run(`DROP TRIGGER IF EXISTS "${t.name.replace(/"/g, '""')}"`);
      // export() resets connection pragmas
      this.db.run("PRAGMA foreign_keys = ON");
    }
  }

  close() {
    this.db.close();
  }

  /** Ops that bring the pwui_* tables up to date. Empty when nothing to do. */
  uiMigrations(): Op[] {
    const v = this.has("pwui_meta")
      ? Number(
          this.get<{ value: string }>("SELECT value FROM pwui_meta WHERE key='schema_version'")
            ?.value ?? 0,
        )
      : 0;
    if (v >= UI_SCHEMA_VERSION) return [];
    const ops: Op[] = UI_SCHEMA.map((sql) => ({ sql }));
    if (v === 0) {
      DEFAULT_COLUMNS.forEach(([id, name, done], i) =>
        ops.push({
          sql: "INSERT OR IGNORE INTO pwui_columns(id,name,position,is_done) VALUES(?,?,?,?)",
          params: [id, name, i, done],
        }),
      );
      DEFAULT_COMMANDS.forEach(([grp, place, what, cmd], i) =>
        ops.push({
          sql: "INSERT OR IGNORE INTO pwui_commands(id,grp,place,what,cmd,position) VALUES(?,?,?,?,?,?)",
          params: ["cmd-default-" + i, grp, place, what, cmd, i],
        }),
      );
    }
    ops.push({
      sql: "INSERT OR REPLACE INTO pwui_meta(key,value) VALUES('schema_version',?)",
      params: [String(UI_SCHEMA_VERSION)],
    });
    return ops;
  }
}

/** Pro Workflow tables whose writes go through FTS triggers on the real database. */
export const touchesFts = (ops: Op[]) =>
  ops.some((o) => /\b(learnings|wiki_pages)\b/i.test(o.sql) && !/^\s*SELECT/i.test(o.sql));
