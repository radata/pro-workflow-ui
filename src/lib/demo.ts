import { UIDB } from "./db";
import { PW_SCHEMA } from "./schema";

const sqlD = (daysAgo: number, h?: number) => {
  const d = new Date(Date.now() - daysAgo * 864e5);
  if (h != null) d.setUTCHours(h, (daysAgo * 37) % 60, 0);
  return d.toISOString().slice(0, 19).replace("T", " ");
};

/** Example database with the real Pro Workflow schema, plus a filled-in UI board. */
export async function buildDemo() {
  const udb = await UIDB.fromBytes();
  const d = udb.db;
  d.exec(PW_SCHEMA);
  const L: [string | null, string, string, string, string, number][] = [
    [
      "shop-api",
      "testing",
      "Use the real Postgres test container in integration tests",
      "Mocked the database layer in tests/orders",
      "Integration tests hit the docker test DB; only unit tests may mock",
      23,
    ],
    [
      "shop-api",
      "git",
      "Never commit directly to main",
      "Pushed a fix straight to main",
      "Branch, open a PR, let CI run",
      17,
    ],
    [
      "shop-api",
      "style",
      "Use zod schemas at every API boundary",
      "Hand-validated request body with if-statements",
      "Define a zod schema next to the route and parse once",
      14,
    ],
    [
      "shop-api",
      "architecture",
      "Keep pricing logic inside src/pricing only",
      "Put discount math in the checkout controller",
      "Call pricing.applyDiscounts() instead",
      9,
    ],
    [
      null,
      "communication",
      "Answer in Dutch when I write in Dutch",
      "Replied in English to a Dutch prompt",
      "Match the language of the latest message",
      31,
    ],
    [
      null,
      "workflow",
      "Run the linter before claiming a task is done",
      "Said 'done' while eslint had 4 errors",
      "Run npm run lint, fix, then report",
      26,
    ],
    [
      null,
      "workflow",
      "Read a file before rewriting it",
      "Overwrote config.ts from memory and lost two keys",
      "Read first, then edit the exact section",
      19,
    ],
    [
      "portal-web",
      "style",
      "Tailwind only, no inline style attributes",
      "Added style={{marginTop:12}}",
      "Use mt-3",
      11,
    ],
    [
      "portal-web",
      "testing",
      "Playwright tests use data-testid, not CSS classes",
      "Selected .btn-primary in an e2e test",
      "Add data-testid and select by it",
      6,
    ],
    [
      "portal-web",
      "architecture",
      "Forms go through the shared useForm hook",
      "Built a one-off form state with useState",
      "Use useForm from src/lib/forms",
      4,
    ],
    [
      null,
      "tooling",
      "Use pnpm, never npm, in this machine's repos",
      "Ran npm install and created package-lock.json",
      "pnpm install; delete the stray lockfile",
      8,
    ],
    [
      null,
      "research",
      "Cite the source URL for every claim added to a wiki",
      "Wrote a claim with no source row",
      "Attach the fetched source before saving the claim",
      3,
    ],
  ];
  const ages = [62, 58, 55, 47, 44, 40, 33, 27, 20, 14, 9, 3];
  L.forEach((r, i) =>
    d.run(
      "INSERT INTO learnings(created_at,project,category,rule,mistake,correction,times_applied) VALUES(?,?,?,?,?,?,?)",
      [sqlD(ages[i], 10), ...r],
    ),
  );
  for (let i = 0; i < 34; i++) {
    const age = 66 - i * 2 + (i % 3 === 0 ? 1 : 0);
    const p = ["shop-api", "portal-web", "shop-api", "notes"][i % 4];
    const prompts = 8 + ((i * 7) % 15);
    const corr = Math.max(0, Math.round(5.5 * Math.exp(-i / 11) + ((i * 5) % 3) - 1));
    d.run("INSERT INTO sessions VALUES(?,?,?,?,?,?,?)", [
      "s" + (1000 + i),
      p,
      sqlD(age, 9 + (i % 8)),
      sqlD(age, 11 + (i % 8)),
      4 + ((i * 3) % 20),
      corr,
      prompts,
    ]);
  }
  d.run(
    "INSERT INTO wikis VALUES('agent-memory','Agent Memory','research','~/.pro-workflow/wikis/agent-memory','global',1,0,?,?)",
    [sqlD(30), sqlD(1)],
  );
  d.run(
    "INSERT INTO wikis VALUES('shop-api-codebase','shop-api codebase','codebase','~/code/shop-api/.claude/wikis/shop-api-codebase','project',0,0,?,?)",
    [sqlD(21), sqlD(6)],
  );
  d.run(
    "INSERT INTO wikis VALUES('release-runbook','Release runbook','codebase','~/.pro-workflow/wikis/release-runbook','global',0,0,?,?)",
    [sqlD(12), sqlD(2)],
  );
  d.run(
    "INSERT INTO wikis VALUES('vector-search','Vector search','research','~/.pro-workflow/wikis/vector-search','global',0,0,?,?)",
    [sqlD(9), sqlD(9)],
  );
  const S = [
    [
      "agent-memory",
      "https://arxiv.org/abs/2304.03442",
      "Generative Agents: Interactive Simulacra of Human Behavior",
      "arxiv",
    ],
    [
      "agent-memory",
      "https://arxiv.org/abs/2310.08560",
      "MemGPT: Towards LLMs as Operating Systems",
      "arxiv",
    ],
    ["agent-memory", "https://github.com/rohitg00/pro-workflow", "pro-workflow README", "github"],
    ["agent-memory", "https://www.sqlite.org/fts5.html", "SQLite FTS5 Extension", "web"],
    ["shop-api-codebase", null, "src/pricing/index.ts", "local"],
  ];
  S.forEach((s, i) =>
    d.run(
      "INSERT INTO wiki_sources(wiki_slug,url,title,fetched_at,content_hash,fetcher) VALUES(?,?,?,?,?,?)",
      [s[0], s[1], s[2], sqlD(28 - i * 4, 8), "h" + i, s[3]],
    ),
  );
  const P: [string, string, string, string, string, string][] = [
    [
      "agent-memory",
      "wiki/overview.md",
      "Agent Memory",
      "Map of this wiki: what kinds of memory an agent can have and where each lives.",
      "overview",
      `# Agent Memory

Agent memory is anything an agent can recall that is **not** in the current context window. This wiki splits it into three kinds:

- [Episodic memory](concepts/episodic-memory.md): what happened, in order.
- [Semantic memory](concepts/semantic-memory.md): distilled facts and rules.
- [Memory consolidation](concepts/consolidation.md): how episodes turn into rules.

Pro Workflow's own \`learnings\` table is semantic memory: each row is one rule. Session logs are episodic.

## Open questions
- When should an old rule be retired?
- How do you score whether a recalled memory actually helped?`,
    ],
    [
      "agent-memory",
      "wiki/concepts/episodic-memory.md",
      "Episodic memory",
      "A time-ordered record of events the agent took part in.",
      "concept",
      `# Episodic memory

Episodic memory stores **what happened**, with timestamps, so the agent can replay or reflect on it later.

In the Generative Agents paper every observation goes into a *memory stream*, and retrieval scores each entry by recency, importance and relevance.

Raw episodes are expensive to keep in context, which is why systems [consolidate](consolidation.md) them into [semantic memory](semantic-memory.md).`,
    ],
    [
      "agent-memory",
      "wiki/concepts/semantic-memory.md",
      "Semantic memory",
      "Facts and rules that hold regardless of when they were learned.",
      "concept",
      `# Semantic memory

Semantic memory holds **stable knowledge**: conventions, preferences, facts about a codebase.

A correction like *"don't mock the database in tests"* becomes one semantic row. Retrieval is usually keyword (BM25 via FTS5) or vector search, or both combined with reciprocal rank fusion.

See also: [[Episodic memory]] and [[MemGPT]].`,
    ],
    [
      "agent-memory",
      "wiki/concepts/consolidation.md",
      "Memory consolidation",
      "Turning many episodes into a few durable rules.",
      "concept",
      `# Memory consolidation

Consolidation compresses repeated experience into rules. MemGPT does this by paging between a small main context and a large archive.

In Pro Workflow the step is explicit: you correct Claude, it proposes a rule, you approve, and the rule lands in \`learnings\`.`,
    ],
    [
      "agent-memory",
      "wiki/entities/memgpt.md",
      "MemGPT",
      "An LLM system that manages its own memory tiers like an operating system.",
      "entity",
      `# MemGPT

MemGPT treats the context window as RAM and external storage as disk, moving information between them with function calls.`,
    ],
    [
      "shop-api-codebase",
      "wiki/modules/pricing.md",
      "Pricing module",
      "Where all discount and tax math lives.",
      "module",
      `# Pricing module

All price changes go through \`pricing.applyDiscounts(cart)\`. Controllers must not compute prices themselves.

Linked rule: *Keep pricing logic inside src/pricing only*.`,
    ],
    [
      "release-runbook",
      "wiki/overview.md",
      "Release runbook",
      "How a change gets from a laptop to production.",
      "overview",
      `# Release runbook

1. Type-check and build the release tarball on the laptop.
2. Upload it, then run the deploy script on the server.
3. Check the health endpoints of every service.

## Checklist
- [x] CI green on the release branch
- [ ] Health endpoints return 200
- [ ] Changelog entry written`,
    ],
  ];
  P.forEach((p, i) =>
    d.run(
      "INSERT INTO wiki_pages(wiki_slug,rel_path,title,summary,page_type,content,updated_at) VALUES(?,?,?,?,?,?,?)",
      [...p, sqlD(20 - i * 3, 12)],
    ),
  );
  const C: [number, number | null, string, number][] = [
    [
      2,
      1,
      "Generative Agents retrieve memories by combining recency, importance and relevance scores.",
      0.92,
    ],
    [2, 1, "Each observation is appended to a time-ordered memory stream.", 0.88],
    [3, 4, "FTS5 ranks matches with BM25 by default.", 0.97],
    [3, 3, "Pro Workflow stores each approved correction as one row in the learnings table.", 0.95],
    [
      4,
      2,
      "MemGPT moves information between main context and archival storage through function calls.",
      0.86,
    ],
    [4, null, "Consolidated rules reduce repeated corrections over time.", 0.55],
    [5, 2, "MemGPT models the context window on an operating system's main memory.", 0.9],
    [1, 3, "Pro Workflow keeps learnings and wikis in one SQLite file.", 0.96],
    [6, 5, "applyDiscounts is the only entry point for price changes.", 0.8],
  ];
  C.forEach((c) =>
    d.run(
      "INSERT INTO wiki_claims(page_id,source_id,text,confidence,last_verified_at) VALUES(?,?,?,?,?)",
      [...c, sqlD(5, 7)],
    ),
  );
  (
    [
      ["memory consolidation in agents", "done", null, 0],
      ["MemGPT archival memory", "done", 1, 1],
      ["reciprocal rank fusion retrieval", "done", 1, 1],
      ["when to retire stale agent rules", "pending", 1, 1],
      ["measuring memory usefulness", "pending", null, 0],
      ["reflection in generative agents", "running", 2, 2],
    ] as const
  ).forEach((s, i) =>
    d.run(
      "INSERT INTO wiki_seeds(wiki_slug,query,status,parent_id,depth,created_at) VALUES('agent-memory',?,?,?,?,?)",
      [s[0], s[1], s[2], s[3], sqlD(25 - i * 3)],
    ),
  );
  d.run("INSERT INTO learnings_wiki VALUES(12,'agent-memory')");
  d.run("INSERT INTO learnings_wiki VALUES(4,'shop-api-codebase')");
  udb.refresh();

  // UI tables + example board
  udb.apply(udb.uiMigrations());
  const cats: [string, string, string, string | null][] = [
    ["cat-products", "Products", "teal", null],
    ["cat-shop", "shop-api", "blue", "cat-products"],
    ["cat-portal", "portal-web", "violet", "cat-products"],
    ["cat-research", "Research", "ochre", null],
    ["cat-memory", "Agent memory", "rose", "cat-research"],
    ["cat-ops", "Ops & releases", "green", null],
  ];
  cats.forEach((c, i) =>
    d.run("INSERT INTO pwui_categories(id,name,color,parent_id,position) VALUES(?,?,?,?,?)", [
      ...c,
      i,
    ]),
  );
  [
    ["agent-memory", "cat-memory"],
    ["vector-search", "cat-research"],
    ["shop-api-codebase", "cat-shop"],
    ["release-runbook", "cat-ops"],
  ].forEach(([w, c], i) => d.run("INSERT INTO pwui_wiki_categories VALUES(?,?,?)", [w, c, i]));
  const T: [
    string,
    string,
    string,
    string | null,
    number,
    string | null,
    string | null,
    number | null,
    number | null,
  ][] = [
    [
      "Move discount math out of checkout controller",
      "Follow the pricing rule.\n\n- [x] Find every place computing prices\n- [ ] Route through `pricing.applyDiscounts()`\n- [ ] Add a regression test",
      "col-doing",
      "cat-shop",
      3,
      "shop-api-codebase",
      "shop-api",
      4,
      2,
    ],
    [
      "Replace mocked DB in orders tests",
      "Use the Postgres test container.",
      "col-next",
      "cat-shop",
      2,
      null,
      "shop-api",
      1,
      5,
    ],
    [
      "zod schemas for /refunds routes",
      "",
      "col-backlog",
      "cat-shop",
      1,
      null,
      "shop-api",
      3,
      null,
    ],
    [
      "Add data-testid to checkout buttons",
      "- [ ] Pay button\n- [ ] Coupon field\n- [ ] Address form",
      "col-review",
      "cat-portal",
      2,
      null,
      "portal-web",
      9,
      -1,
    ],
    [
      "Port settings form to useForm",
      "",
      "col-backlog",
      "cat-portal",
      1,
      null,
      "portal-web",
      10,
      null,
    ],
    [
      "Research: when to retire stale rules",
      "Seeded in the agent-memory wiki. Read the results and decide on a policy.",
      "col-next",
      "cat-memory",
      2,
      "agent-memory",
      null,
      null,
      7,
    ],
    [
      "Write a page on reflection loops",
      "",
      "col-backlog",
      "cat-memory",
      1,
      "agent-memory",
      null,
      null,
      null,
    ],
    [
      "Compare sqlite-vec vs plain dot-product",
      "",
      "col-backlog",
      "cat-research",
      1,
      "vector-search",
      null,
      null,
      null,
    ],
    [
      "Ship release 2.4",
      "- [x] Build tarball\n- [x] Deploy\n- [ ] Health check all services",
      "col-doing",
      "cat-ops",
      3,
      "release-runbook",
      null,
      null,
      0,
    ],
    ["Rotate ENCRYPTION_KEY on staging", "", "col-done", "cat-ops", 2, null, null, null, null],
    [
      "Lint before saying done",
      "Rule is sticking; corrections dropped.",
      "col-done",
      null,
      1,
      null,
      null,
      6,
      null,
    ],
  ];
  T.forEach((t, i) => {
    const [title, body, col, cat, prio, wiki, project, learning, due] = t;
    d.run(
      "INSERT INTO pwui_tasks(id,title,body,column_id,category_id,priority,wiki_slug,project,learning_id,due_at,position,created_at,updated_at,completed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [
        "task-demo-" + i,
        title,
        body,
        col,
        cat,
        prio,
        wiki,
        project,
        learning,
        due == null ? null : sqlD(-due).slice(0, 10),
        i,
        sqlD(20 - i),
        sqlD(i % 5),
        col === "col-done" ? sqlD(1 + (i % 3)) : null,
      ],
    );
  });
  udb.refresh();
  return udb;
}
