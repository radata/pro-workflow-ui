import type { ReactNode } from "react";
import { Code, Eyebrow, Panel, Pill } from "../components/ui";
import { useUI } from "../store";

const Row = ({ k, children }: { k: ReactNode; children: ReactNode }) => (
  <>
    <dt className="font-semibold">{k}</dt>
    <dd className="text-muted">{children}</dd>
  </>
);

export function Help() {
  const { source } = useUI();
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">Help</p>
        <h1 className="font-read text-[28px] font-semibold leading-tight">How UI works</h1>
      </div>

      <Panel className="flex flex-col gap-3">
        <h2 className="text-[16px] font-semibold">Three ways to run it</h2>
        <p className="text-[13px] text-muted">
          You are in{" "}
          <Pill tone="acc">
            {source.mode === "server"
              ? "live server"
              : source.mode === "file"
                ? "browser file"
                : "example"}
          </Pill>{" "}
          mode right now.
        </p>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-3 text-[13px]">
          <Row k="Example">
            Built-in sample data with the real schema. Changes stay in this browser.
          </Row>
          <Row k="Browser file">
            <span>
              Open <Code>~/.pro-workflow/data.db</Code> or drop it on the page. It's read in your
              browser and never uploaded. Changes autosave to this browser; <b>Download</b> exports
              a copy, and in Chrome or Edge <b>Save</b> writes back to the file you picked. Only
              save back when no Claude Code session is running. Browser SQLite has no FTS5, so after
              saving, rebuild the search indexes (command below; UI reminds you).
            </span>
          </Row>
          <Row k="Live server">
            <span>
              <Code>pnpm build && pnpm serve</Code>, or <Code>docker compose up -d</Code>, then open{" "}
              <Code>http://localhost:4319</Code>. UI reads a consistent snapshot of the live
              database and replays each change onto it inside a transaction with Node's built-in
              SQLite. FTS triggers fire normally and the write-ahead log stays intact. Wiki edits
              are also written to the markdown files, and the page refreshes by itself when Claude
              Code adds rules or sessions.
            </span>
          </Row>
        </dl>
        <p className="text-[12px] text-muted">
          To open the folder in a macOS file picker, press <Code>Cmd</Code> + <Code>Shift</Code> +{" "}
          <Code>.</Code> to show hidden files, or <Code>Cmd</Code> + <Code>Shift</Code> +{" "}
          <Code>G</Code> and type <Code>~/.pro-workflow</Code>.
        </p>
      </Panel>

      <Panel className="flex flex-col gap-3">
        <h2 className="text-[16px] font-semibold">What the words mean</h2>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2.5 text-[13px]">
          <Row k="Rule">
            A correction you approved with /learn-rule or at /wrap-up. Loaded at every session
            start.
          </Row>
          <Row k="Wiki">
            A folder of markdown notes on one topic, made with /wiki init. Relevant pages are added
            to Claude's context when you mention the topic.
          </Row>
          <Row k="Question">
            A research seed. The research loop answers it and adds follow-up questions, up to a page
            and budget limit.
          </Row>
          <Row k="Source">
            Something fetched from the web, arXiv or GitHub to answer a question.
          </Row>
          <Row k="Claim">One fact on a page, linked to its source, with a confidence score.</Row>
          <Row k="Task">
            A card on UI's board. Can link to a wiki and a rule, and be queued as a research
            question.
          </Row>
          <Row k="Category">
            UI's own nested folders. The same tree organises tasks and wikis.
          </Row>
        </dl>
      </Panel>

      <Panel className="flex flex-col gap-3">
        <h2 className="text-[16px] font-semibold">What UI adds to data.db</h2>
        <p className="text-[13px] text-muted">
          UI only creates tables starting with <Code>pwui_</Code>: <Code>pwui_categories</Code>, <Code>pwui_columns</Code>,{" "}
          <Code>pwui_tasks</Code>, <Code>pwui_commands</Code>, the category links{" "}
          <Code>pwui_wiki_categories</Code>, <Code>pwui_learning_categories</Code> and{" "}
          <Code>pwui_command_categories</Code>, and <Code>pwui_meta</Code>. Pro Workflow ignores
          them. Edits to
          rules, wiki pages and research questions go into Pro Workflow's own tables, exactly as its
          CLI would write them.
        </p>
      </Panel>

      <Panel>
        <Eyebrow className="mb-3">Commands that fill this page</Eyebrow>
        <table className="w-full text-[13px]">
          <tbody className="divide-y divide-line">
            {[
              ["/learn-rule", "Save a correction as a rule"],
              ["/wiki init <slug>", "Start a new wiki"],
              ['/wiki seed <slug> "question"', "Queue a research question"],
              [
                "/wiki research <slug> --max-pages 5 --budget-usd 0.50",
                "Run the research loop with a cap",
              ],
              ['/wiki ask "…" --wiki <slug>', "Search a wiki from Claude Code"],
            ].map(([c, d]) => (
              <tr key={c}>
                <td className="py-2 pr-4 font-mono text-[12px]">{c}</td>
                <td className="py-2 text-muted">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
