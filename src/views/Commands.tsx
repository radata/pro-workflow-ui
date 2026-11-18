import { Check, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  ALL,
  CategoryBadge,
  CategoryOptions,
  CategoryTree,
  NONE,
  useCategoryScope,
} from "../components/CategoryTree";
import {
  Button,
  copyText,
  cx,
  Empty,
  Field,
  Input,
  Modal,
  Pill,
  Select,
  Textarea,
} from "../components/ui";
import { endDrag, startDrag } from "../lib/dnd";
import { command, commandCat, q, type Command } from "../lib/model";
import { go } from "../lib/route";
import { useUI, useQ } from "../store";

const cmdId = (c: Command) => c.id;

export function Commands({ parts }: { parts: string[] }) {
  const { mutate } = useUI();
  // #commands/in/<category> filters by board category.
  const selected = parts[0] === "in" ? parts[1] || ALL : ALL;
  const cmds = useQ(q.commands);
  const cats = useQ(q.categories);
  const links = useQ(q.commandCats);
  const { counts, visible, catOf } = useCategoryScope(cmds, cmdId, links, selected);
  const [edit, setEdit] = useState<Command | "new" | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const groups = useMemo(() => {
    const g: Record<string, Command[]> = {};
    visible.forEach((c) => (g[c.grp] ??= []).push(c));
    return Object.entries(g);
  }, [visible]);
  const allGroups = useMemo(() => [...new Set(cmds.map((c) => c.grp))], [cmds]);
  return (
    <div className="grid gap-6 lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="scroll-thin lg:sticky lg:top-[116px] lg:max-h-[calc(100vh-140px)] lg:overflow-y-auto">
        <CategoryTree
          noun="command"
          accept="command"
          selected={selected}
          onSelect={(id) => go("commands", "in", id)}
          counts={counts}
          onDropItem={(catId, item) =>
            mutate(
              commandCat(item.id, catId),
              [],
              `Moved to ${cats.find((c) => c.id === catId)?.name ?? "Uncategorized"}`,
            )
          }
        />
      </aside>
      <div className="flex min-w-0 max-w-4xl flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-[70ch]">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              Commands
            </p>
            <h1 className="font-read text-[28px] font-semibold leading-tight">
              {selected === ALL
                ? "Your shell commands"
                : selected === NONE
                  ? "Uncategorized"
                  : cats.find((c) => c.id === selected)?.name}
            </h1>
            <p className="mt-1 text-[13px] text-muted">
              Copy, paste into a terminal. Stored in{" "}
              <span className="font-mono">pwui_commands</span> inside data.db, so they travel with
              your memory instead of living in a code file.
            </p>
          </div>
          <Button variant="primary" onClick={() => setEdit("new")}>
            <Plus size={14} /> Add command
          </Button>
        </div>
        {groups.length ? (
          groups.map(([g, items]) => (
            <section key={g} className="flex flex-col gap-2">
              <h2 className="text-[14px] font-semibold">{g}</h2>
              {items.map((c) => (
                <div
                  key={c.id}
                  draggable
                  onDragStart={(e) => (startDrag(e, { type: "command", id: c.id }), setDragging(c.id))}
                  onDragEnd={() => (endDrag(), setDragging(null))}
                  className={cx(
                    "group overflow-hidden rounded-xl border border-line bg-panel",
                    dragging === c.id && "opacity-40",
                  )}
                >
                  <div className="flex items-start justify-between gap-3 px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                      <Pill>{c.place}</Pill>
                      {catOf(c) && <CategoryBadge id={catOf(c)} />}
                      {c.what}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Edit"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                        onClick={() => setEdit(c)}
                      >
                        <Pencil size={13} />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Delete"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                        onClick={() =>
                          confirm("Delete this command?") && mutate(command.remove(c.id))
                        }
                      >
                        <Trash2 size={13} />
                      </Button>
                      <Button
                        size="sm"
                        onClick={async () => {
                          await copyText(c.cmd);
                          setCopied(c.id);
                          setTimeout(() => setCopied(null), 1200);
                        }}
                      >
                        {copied === c.id ? <Check size={12} /> : <Copy size={12} />}{" "}
                        {copied === c.id ? "Copied" : "Copy"}
                      </Button>
                    </div>
                  </div>
                  <pre className="scroll-thin overflow-x-auto border-t border-line bg-bg px-4 py-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-all">
                    {c.cmd}
                  </pre>
                </div>
              ))}
            </section>
          ))
        ) : (
          <Empty>
            {cmds.length
              ? "No commands in this category yet. Drag one here from another category."
              : "No commands yet."}
          </Empty>
        )}
      </div>
      {edit && (
        <CommandForm
          c={edit === "new" ? null : edit}
          groups={allGroups}
          next={cmds.length}
          boardCat={
            edit !== "new"
              ? (catOf(edit) ?? "")
              : selected === ALL || selected === NONE
                ? ""
                : selected
          }
          onClose={() => setEdit(null)}
        />
      )}
    </div>
  );
}

function CommandForm({
  c,
  groups,
  next,
  boardCat,
  onClose,
}: {
  c: Command | null;
  groups: string[];
  next: number;
  boardCat: string;
  onClose: () => void;
}) {
  const { mutate } = useUI();
  const [f, setF] = useState({
    grp: c?.grp ?? groups[0] ?? "General",
    place: c?.place ?? "laptop",
    what: c?.what ?? "",
    cmd: c?.cmd ?? "",
  });
  const [board, setBoard] = useState(boardCat);
  const ok = f.what.trim() && f.cmd.trim();
  const save = () => {
    if (c) {
      const ops = [
        ...command.update(c.id, f),
        ...(board !== boardCat ? commandCat(c.id, board || null) : []),
      ];
      return mutate(ops) && onClose();
    }
    // command ids are minted in command.create; read it back from the op to link the category.
    const ops = command.create({ ...f, position: next });
    const id = ops[0].params?.[0] as string;
    return mutate([...ops, ...(board ? commandCat(id, board) : [])]) && onClose();
  };
  return (
    <Modal
      wide
      title={c ? "Edit command" : "Add command"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!ok} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Category" hint="Shared with the board, wikis and rules.">
            <Select value={board} onChange={(e) => setBoard(e.target.value)}>
              <option value="">Uncategorized</option>
              <CategoryOptions />
            </Select>
          </Field>
          <Field label="Group">
            <Input
              list="cmd-groups"
              value={f.grp}
              onChange={(e) => setF({ ...f, grp: e.target.value })}
            />
            <datalist id="cmd-groups">
              {groups.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </Field>
          <Field label="Runs on">
            <Input
              list="cmd-places"
              value={f.place}
              onChange={(e) => setF({ ...f, place: e.target.value })}
            />
            <datalist id="cmd-places">
              <option value="laptop" />
              <option value="server" />
              <option value="container" />
            </datalist>
          </Field>
        </div>
        <Field label="What it does">
          <Input autoFocus value={f.what} onChange={(e) => setF({ ...f, what: e.target.value })} />
        </Field>
        <Field label="Command">
          <Textarea
            rows={7}
            value={f.cmd}
            onChange={(e) => setF({ ...f, cmd: e.target.value })}
            className="font-mono text-[12px]"
            spellCheck={false}
          />
        </Field>
      </div>
    </Modal>
  );
}
