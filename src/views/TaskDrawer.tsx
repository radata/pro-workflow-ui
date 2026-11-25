import { BookOpen, CircleHelp, FlaskConical, GraduationCap, Link2, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CategoryOptions } from "../components/CategoryTree";
import { Button, cx, Eyebrow, Field, Input, Segmented, Select, Textarea } from "../components/ui";
import { ago, checklist, fmtDT } from "../lib/format";
import { renderMd, toggleCheck } from "../lib/markdown";
import { PRIORITIES, q, seed, task, type Task } from "../lib/model";
import { copyRef, uiUrl } from "../lib/reference";
import { go } from "../lib/route";
import { useUI, useQ } from "../store";
import { Drawer } from "../components/ui";

export function TaskDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { mutate, db, toast } = useUI();
  const t = useQ((d) => d.get<Task>("SELECT * FROM pwui_tasks WHERE id=?", [id]), [id]);
  const columns = useQ(q.columns);
  const wikis = useQ(q.wikis);
  const rules = useQ(q.learnings);
  const projects = useQ(q.projects);
  const [title, setTitle] = useState(t?.title ?? "");
  const [body, setBody] = useState(t?.body ?? "");
  const [mode, setMode] = useState<"write" | "preview">(t?.body ? "preview" : "write");
  const [notesHelp, setNotesHelp] = useState(false);
  useEffect(() => {
    setTitle(t?.title ?? "");
    setBody(t?.body ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t?.id]);
  const html = useMemo(() => renderMd(body || ""), [body]);
  if (!t) return null;

  const save = (patch: Partial<Task>) => mutate(task.update(t.id, patch));
  const saveBody = (b: string) => b !== (t.body ?? "") && save({ body: b || null });
  const cl = checklist(body);
  const column = columns.find((c) => c.id === t.column_id);
  const rule = rules.find((r) => r.id === t.learning_id);
  const canSeed =
    db.has("wiki_seeds") && !!t.wiki_slug && wikis.some((w) => w.slug === t.wiki_slug);

  return (
    <Drawer onClose={onClose} label="Task">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-panel/95 px-5 py-3 backdrop-blur">
        <span className="font-mono text-[11px] text-muted">
          {column?.name ?? "No column"} · updated {ago(t.updated_at)}
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Copy reference"
            title="Copy a reference to this task, to paste to Claude"
            onClick={() =>
              void copyRef(
                uiUrl("board", "all", t.id),
                `task ${t.id} "${t.title}" · pwui_tasks in ~/.pro-workflow/data.db`,
                toast,
              )
            }
          >
            <Link2 size={15} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete task"
            title="Delete task"
            onClick={() => {
              if (confirm(`Delete "${t.title}"?`)) {
                mutate(task.remove(t.id), [], "Task deleted");
                onClose();
              }
            }}
          >
            <Trash2 size={15} />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-5 px-5 py-5">
        <textarea
          value={title}
          rows={1}
          aria-label="Title"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title !== t.title && save({ title: title.trim() })}
          onKeyDown={(e) =>
            e.key === "Enter" && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())
          }
          className="field-sizing-content w-full resize-none bg-transparent font-read text-[26px] leading-tight font-semibold focus:outline-none"
        />

        <div className="grid grid-cols-2 gap-3">
          <Field label="Column">
            <Select
              value={t.column_id ?? ""}
              onChange={(e) => {
                const c = columns.find((x) => x.id === e.target.value);
                if (c) mutate(task.move(t.id, c, t.position));
              }}
            >
              {!column && <option value="">—</option>}
              {columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Category">
            <Select
              value={t.category_id ?? ""}
              onChange={(e) => save({ category_id: e.target.value || null })}
            >
              <option value="">Uncategorized</option>
              <CategoryOptions />
            </Select>
          </Field>
          <Field label="Priority" className="col-span-2">
            <Segmented
              value={t.priority}
              onChange={(v) => save({ priority: v })}
              options={PRIORITIES.map((p) => ({ v: p.v, label: p.label }))}
            />
          </Field>
          <Field label="Due">
            <Input
              type="date"
              value={t.due_at ?? ""}
              onChange={(e) => save({ due_at: e.target.value || null })}
            />
          </Field>
          <Field label="Project">
            <Input
              list="pwui-projects"
              defaultValue={t.project ?? ""}
              key={t.project ?? ""}
              placeholder="e.g. shop-api"
              onBlur={(e) =>
                e.target.value.trim() !== (t.project ?? "") &&
                save({ project: e.target.value.trim() || null })
              }
            />
            <datalist id="pwui-projects">
              {projects.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </Field>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Eyebrow>
              Notes{" "}
              {cl.total > 0 && (
                <span
                  className={cx(
                    "ml-1 font-mono normal-case tracking-normal",
                    cl.done === cl.total ? "text-good" : "",
                  )}
                >
                  · {cl.done}/{cl.total} done
                </span>
              )}
              <button
                type="button"
                onClick={() => setNotesHelp((v) => !v)}
                aria-expanded={notesHelp}
                aria-label="How to write notes and checklists"
                title="Markdown — how to add a checklist"
                className={cx(
                  "ml-1.5 inline-flex align-middle text-muted hover:text-current",
                  notesHelp && "text-current",
                )}
              >
                <CircleHelp size={13} />
              </button>
            </Eyebrow>
            <Segmented
              value={mode}
              onChange={(m) => (m === "preview" && saveBody(body), setMode(m))}
              options={[
                { v: "write", label: "Write" },
                { v: "preview", label: "Preview" },
              ]}
            />
          </div>
          {notesHelp && (
            <div className="rounded-md border border-line bg-sunk p-3 text-[12.5px] leading-relaxed text-muted">
              Notes are Markdown. Start a line with <code className="font-mono">- [ ]</code> to make a
              checkbox; <code className="font-mono">- [x]</code> is ticked. In Preview, click a box to tick
              it — the count shows here and on the card.
              <pre className="mt-2 font-mono text-[12px] text-current">
                {"- [ ] Reload Caddy on server 8\n- [x] Add the new IP to the firewall"}
              </pre>
            </div>
          )}
          {cl.total > 0 && (
            <div className="h-1 overflow-hidden rounded-full bg-sunk">
              <div
                className="h-full rounded-full bg-good transition-all"
                style={{ width: `${(cl.done / cl.total) * 100}%` }}
              />
            </div>
          )}
          {mode === "write" ? (
            <Textarea
              value={body}
              autoFocus={!body}
              onChange={(e) => setBody(e.target.value)}
              onBlur={() => saveBody(body)}
              rows={10}
              placeholder={"Markdown. Checklists work:\n- [ ] first step\n- [ ] second step"}
              className="font-mono text-[12.5px]"
            />
          ) : body ? (
            <div
              className="md compact min-h-24 cursor-text rounded-md border border-line p-3"
              onClick={(e) => {
                const el = e.target as HTMLElement;
                if (el instanceof HTMLInputElement && el.dataset.i != null) {
                  const nb = toggleCheck(body, +el.dataset.i);
                  setBody(nb);
                  saveBody(nb);
                } else if (!el.closest("a")) setMode("write");
              }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setMode("write")}
              className="rounded-md border border-dashed border-line p-4 text-left text-[13px] text-muted hover:border-accent"
            >
              Add notes…
            </button>
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-line bg-sunk/50 p-3">
          <Eyebrow>Linked to Pro Workflow</Eyebrow>
          <Field label="Wiki">
            <div className="flex gap-2">
              <Select
                value={t.wiki_slug ?? ""}
                onChange={(e) => save({ wiki_slug: e.target.value || null })}
              >
                <option value="">None</option>
                {wikis.map((w) => (
                  <option key={w.slug} value={w.slug}>
                    {w.title}
                  </option>
                ))}
              </Select>
              {t.wiki_slug && (
                <Button
                  aria-label="Open wiki"
                  title="Open wiki"
                  size="icon"
                  className="size-8"
                  onClick={() => go("wikis", t.wiki_slug)}
                >
                  <BookOpen size={14} />
                </Button>
              )}
            </div>
          </Field>
          <Field label="Rule">
            <div className="flex gap-2">
              <Select
                value={t.learning_id ?? ""}
                onChange={(e) => save({ learning_id: e.target.value ? +e.target.value : null })}
              >
                <option value="">None</option>
                {rules.map((r) => (
                  <option key={r.id} value={r.id}>
                    #{r.id} {r.rule.slice(0, 70)}
                  </option>
                ))}
              </Select>
              {rule && (
                <Button
                  aria-label="Open rule"
                  title="Open rule"
                  size="icon"
                  className="size-8"
                  onClick={() => go("rules", rule.id)}
                >
                  <GraduationCap size={14} />
                </Button>
              )}
            </div>
          </Field>
          {canSeed && (
            <Button
              variant="soft"
              className="self-start"
              onClick={() =>
                mutate(
                  seed.create(t.wiki_slug!, t.title, null, 0),
                  [],
                  "Queued. The research loop will pick it up on the next /wiki research run.",
                )
              }
            >
              <FlaskConical size={14} /> Queue as research question
            </Button>
          )}
        </div>

        <p className="font-mono text-[11px] text-muted">
          created {fmtDT(t.created_at)}
          {t.completed_at && ` · completed ${fmtDT(t.completed_at)}`}
        </p>
      </div>
    </Drawer>
  );
}
