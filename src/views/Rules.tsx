import { Link2, Minus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  ALL,
  CategoryBadge,
  CategoryOptions,
  CategoryTree,
  NONE,
  useCategoryScope,
} from "../components/CategoryTree";
import { Button, cx, Empty, Field, Input, Modal, Pill, Select, Textarea } from "../components/ui";
import { endDrag, startDrag } from "../lib/dnd";
import { fmtD, plural } from "../lib/format";
import { effectiveCat, learning, learningCat, q, type Learning } from "../lib/model";
import { copyRef, uiUrl } from "../lib/reference";
import { go } from "../lib/route";
import { useUI, useQ } from "../store";

const ruleId = (r: Learning) => String(r.id);

export function Rules({ parts }: { parts: string[] }) {
  const { db, mutate, toast } = useUI();
  // #rules/<id> focuses a rule, #rules/in/<category> filters by board category.
  const inCat = parts[0] === "in";
  const selected = inCat ? parts[1] || ALL : ALL;
  const focus = !inCat && parts[0] ? +parts[0] : null;
  const all = useQ(q.learnings);
  const boardCats = useQ(q.categories);
  const links = useQ(q.learningCats);
  const projectCats = useQ(q.projectCats);
  // A rule's category is its own, else its project's (see effectiveCat).
  const effective = useMemo(() => {
    const m: Record<string, string> = {};
    all.forEach((r) => {
      const c = effectiveCat(links[ruleId(r)], r.project, projectCats);
      if (c) m[ruleId(r)] = c;
    });
    return m;
  }, [all, links, projectCats]);
  const { counts, visible, catOf } = useCategoryScope(all, ruleId, effective, selected);
  const [dragging, setDragging] = useState<number | null>(null);
  const wikis = useQ(q.wikis);
  const scope = useQ((d) =>
    d.has("learnings_wiki")
      ? Object.fromEntries(
          d
            .all<{ learning_id: number; wiki_slug: string }>("SELECT * FROM learnings_wiki")
            .map((r) => [r.learning_id, r.wiki_slug]),
        )
      : {},
  );
  const [s, setS] = useState("");
  const [catF, setCatF] = useState("");
  const [proj, setProj] = useState("");
  const [sort, setSort] = useState<"new" | "used">("new");
  const [edit, setEdit] = useState<Learning | "new" | null>(null);
  const cats = useMemo(() => [...new Set(all.map((r) => r.category))].sort(), [all]);
  const projs = useMemo(() => [...new Set(all.map((r) => r.project ?? ""))].sort(), [all]);

  const rows = useMemo(() => {
    const qq = s.toLowerCase().trim();
    const r = visible.filter(
      (x) =>
        (!catF || x.category === catF) &&
        (!proj || (proj === "__global" ? !x.project : x.project === proj)) &&
        (!qq ||
          [x.rule, x.mistake, x.correction, x.category, x.project]
            .join(" ")
            .toLowerCase()
            .includes(qq)),
    );
    return sort === "used"
      ? [...r].sort((a, b) => (b.times_applied || 0) - (a.times_applied || 0))
      : r;
  }, [visible, s, catF, proj, sort]);

  useEffect(() => {
    if (focus)
      setTimeout(
        () =>
          document
            .getElementById(`rule-${focus}`)
            ?.scrollIntoView({ block: "center", behavior: "smooth" }),
        50,
      );
  }, [focus]);

  if (!db.has("learnings"))
    return <Empty>This file has no learnings table. Is it Pro Workflow's data.db?</Empty>;
  return (
    <div className="grid gap-6 lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="scroll-thin lg:sticky lg:top-[116px] lg:max-h-[calc(100vh-140px)] lg:overflow-y-auto">
        <CategoryTree
          noun="rule"
          accept="rule"
          selected={selected}
          onSelect={(id) => go("rules", "in", id)}
          counts={counts}
          onDropItem={(catId, item) =>
            mutate(
              learningCat(+item.id, catId),
              [],
              `Moved to ${boardCats.find((c) => c.id === catId)?.name ?? "Uncategorized"}`,
            )
          }
        />
      </aside>
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-[70ch]">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Rules</p>
          <h1 className="font-read text-[28px] font-semibold leading-tight">
            {selected === ALL
              ? "What Claude has learned"
              : selected === NONE
                ? "Uncategorized"
                : boardCats.find((c) => c.id === selected)?.name}
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            Each rule came from a correction. <b className="text-fg">Mistake</b> is what Claude did,{" "}
            <b className="text-fg">fix</b> is what you wanted. Global rules (no project) load in
            every repo. Edits here are what the next session loads.
          </p>
        </div>
        <Button variant="primary" onClick={() => setEdit("new")}>
          <Plus size={14} /> New rule
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search
            size={14}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
          />
          <Input
            value={s}
            onChange={(e) => setS(e.target.value)}
            placeholder="Search rules, mistakes, fixes"
            className="pl-8"
            aria-label="Search rules"
          />
        </div>
        <Select
          value={catF}
          onChange={(e) => setCatF(e.target.value)}
          className="w-auto"
          aria-label="Rule tag"
          title="The category Pro Workflow stored with the rule"
        >
          <option value="">All tags</option>
          {cats.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <Select
          value={proj}
          onChange={(e) => setProj(e.target.value)}
          className="w-auto"
          aria-label="Project"
        >
          <option value="">All projects</option>
          {projs.map((p) => (
            <option key={p} value={p || "__global"}>
              {p || "Global (every project)"}
            </option>
          ))}
        </Select>
        <Select
          value={sort}
          onChange={(e) => setSort(e.target.value as "new" | "used")}
          className="w-auto"
          aria-label="Sort"
        >
          <option value="new">Newest first</option>
          <option value="used">Most used</option>
        </Select>
      </div>
      <p className="-mb-3 text-[12px] text-muted">{plural(rows.length, "rule")}</p>
      {rows.length ? (
        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
          {rows.map((r) => (
            <div
              id={`rule-${r.id}`}
              key={r.id}
              draggable
              onDragStart={(e) => (startDrag(e, { type: "rule", id: ruleId(r) }), setDragging(r.id))}
              onDragEnd={() => (endDrag(), setDragging(null))}
              className={cx(
                "group grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 px-4 py-3.5 transition-colors",
                focus === r.id && "bg-accent-soft/60",
                dragging === r.id && "opacity-40",
              )}
            >
              <div className="text-[15px] font-medium">{r.rule}</div>
              <div
                className="flex items-center gap-0.5 font-mono text-[12px] text-accent"
                title="Times applied"
              >
                <button
                  type="button"
                  aria-label="Decrease"
                  className="rounded p-0.5 opacity-0 hover:bg-sunk group-hover:opacity-100"
                  onClick={() =>
                    mutate(
                      learning.update(r.id, {
                        times_applied: Math.max(0, (r.times_applied || 0) - 1),
                      }),
                    )
                  }
                >
                  <Minus size={11} />
                </button>
                used {r.times_applied || 0}×
                <button
                  type="button"
                  aria-label="Increase"
                  className="rounded p-0.5 opacity-0 hover:bg-sunk group-hover:opacity-100"
                  onClick={() =>
                    mutate(learning.update(r.id, { times_applied: (r.times_applied || 0) + 1 }))
                  }
                >
                  <Plus size={11} />
                </button>
              </div>
              {(r.mistake || r.correction) && (
                <dl className="col-span-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[13px]">
                  {r.mistake && (
                    <>
                      <dt className="pt-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-bad/80">
                        Mistake
                      </dt>
                      <dd>{r.mistake}</dd>
                    </>
                  )}
                  {r.correction && (
                    <>
                      <dt className="pt-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-good">
                        Fix
                      </dt>
                      <dd>{r.correction}</dd>
                    </>
                  )}
                </dl>
              )}
              <div className="col-span-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                {catOf(r) && <CategoryBadge id={catOf(r)} />}
                <Pill tone="acc">{r.category}</Pill>
                <Pill>{r.project || "global"}</Pill>
                {scope[r.id] && (
                  <button type="button" onClick={() => go("wikis", scope[r.id])}>
                    <Pill tone="och" className="cursor-pointer underline">
                      wiki: {wikis.find((w) => w.slug === scope[r.id])?.title ?? scope[r.id]}
                    </Pill>
                  </button>
                )}
                <span>
                  #{r.id} · {fmtD(r.created_at)}
                </span>
                <span className="ml-auto flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Copy a reference to this rule, to paste to Claude"
                    onClick={() =>
                      void copyRef(
                        uiUrl("rules", r.id),
                        `rule #${r.id} (learnings.id=${r.id}) "${r.rule.length > 80 ? r.rule.slice(0, 80) + "…" : r.rule}"`,
                        toast,
                      )
                    }
                  >
                    <Link2 size={12} /> Reference
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEdit(r)}>
                    <Pencil size={12} /> Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="hover:!text-bad"
                    onClick={() =>
                      confirm(`Delete rule #${r.id}? Claude stops loading it next session.`) &&
                      mutate(learning.remove(r.id, db.has("learnings_wiki")), [], "Rule deleted")
                    }
                  >
                    <Trash2 size={12} /> Delete
                  </Button>
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty>
          {all.length && selected !== ALL
            ? "No rules in this category yet. Drag one here from another category."
            : "No rules match."}
        </Empty>
      )}
      {edit && (
        <RuleForm
          rule={edit === "new" ? null : edit}
          cats={cats}
          projs={projs.filter(Boolean)}
          scope={edit !== "new" ? scope[edit.id] : undefined}
          boardCat={
            edit !== "new"
              ? (links[ruleId(edit)] ?? "") // only the rule's own; inherited stays inherited
              : selected === ALL || selected === NONE
                ? ""
                : selected
          }
          onClose={() => setEdit(null)}
        />
      )}
    </div>
    </div>
  );
}

function RuleForm({
  rule,
  cats,
  projs,
  scope,
  boardCat,
  onClose,
}: {
  rule: Learning | null;
  cats: string[];
  projs: string[];
  scope?: string;
  boardCat: string;
  onClose: () => void;
}) {
  const { mutate, db } = useUI();
  const wikis = useQ(q.wikis);
  const [f, setF] = useState({
    rule: rule?.rule ?? "",
    category: rule?.category ?? "workflow",
    project: rule?.project ?? "",
    mistake: rule?.mistake ?? "",
    correction: rule?.correction ?? "",
    wiki: scope ?? "",
    board: boardCat,
  });
  const up = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const save = () => {
    const data = {
      rule: f.rule.trim(),
      category: f.category.trim() || "workflow",
      project: f.project.trim() || null,
      mistake: f.mistake.trim() || null,
      correction: f.correction.trim() || null,
    };
    let ops = rule ? learning.update(rule.id, data) : learning.create(data);
    if (db.has("learnings_wiki") && rule && (f.wiki || null) !== (scope || null))
      ops = [...ops, ...learning.scope(rule.id, f.wiki || null)];
    if (!rule && db.has("learnings_wiki") && f.wiki)
      ops = [
        ...ops,
        {
          sql: "INSERT INTO learnings_wiki(learning_id,wiki_slug) VALUES(last_insert_rowid(),?)",
          params: [f.wiki],
        },
      ];
    if (rule && f.board !== boardCat) ops = [...ops, ...learningCat(rule.id, f.board || null)];
    // learnings_wiki is keyed by learning_id too, so last_insert_rowid() is still the new rule.
    if (!rule && f.board)
      ops = [
        ...ops,
        {
          sql: "INSERT INTO pwui_learning_categories(learning_id,category_id) VALUES(last_insert_rowid(),?)",
          params: [f.board],
        },
      ];
    if (mutate(ops, [], rule ? "Rule updated" : "Rule added. Claude loads it next session."))
      onClose();
  };
  return (
    <Modal
      title={rule ? `Edit rule #${rule.id}` : "New rule"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!f.rule.trim()} onClick={save}>
            {rule ? "Save" : "Add rule"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Rule">
          <Textarea
            autoFocus
            rows={2}
            value={f.rule}
            onChange={up("rule")}
            placeholder="Run the linter before claiming a task is done"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Board category" hint="Shared with the board, wikis and commands.">
            <Select value={f.board} onChange={up("board")}>
              <option value="">Uncategorized</option>
              <CategoryOptions />
            </Select>
          </Field>
          <Field label="Tag" hint="Pro Workflow's own category; /replay searches it.">
            <Input list="rule-cats" value={f.category} onChange={up("category")} />
            <datalist id="rule-cats">
              {cats.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Project" hint="Empty = global, loads in every repo.">
            <Input
              list="rule-projs"
              value={f.project}
              onChange={up("project")}
              placeholder="global"
            />
            <datalist id="rule-projs">
              {projs.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
        </div>
        <Field label="Mistake">
          <Textarea
            rows={2}
            value={f.mistake}
            onChange={up("mistake")}
            placeholder="What Claude did"
          />
        </Field>
        <Field label="Fix">
          <Textarea
            rows={2}
            value={f.correction}
            onChange={up("correction")}
            placeholder="What you wanted instead"
          />
        </Field>
        {db.has("learnings_wiki") && (
          <Field
            label="Scoped to wiki"
            hint="Optional. Scoped rules load alongside that wiki's pages."
          >
            <Select value={f.wiki} onChange={up("wiki")}>
              <option value="">Not scoped</option>
              {wikis.map((w) => (
                <option key={w.slug} value={w.slug}>
                  {w.title}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
    </Modal>
  );
}
