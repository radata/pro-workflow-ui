/**
 * "Copy reference": a two-line snippet to paste into a Claude session so you both point at
 * the same thing. Line 1 is the UI link (opens it here). Line 2 is what Claude needs to
 * find it without the browser: a file path for wiki pages, a table and id for everything else.
 *
 *   http://localhost:4319/#/wikis/agent-memory/pages/12/open-questions
 *   wiki page 12 · /home/you/.pro-workflow/wikis/agent-memory/wiki/overview.md § Open questions
 */
import { copyText } from "../components/ui";

/** Absolute UI URL for a route, from wherever UI is being viewed (localhost or LAN). */
export const uiUrl = (...parts: (string | number)[]) =>
  `${location.origin}${location.pathname}#/${parts.map((p) => encodeURIComponent(String(p))).join("/")}`;

/** GitHub-style heading slug: "The four rules" -> "the-four-rules". */
export const headingSlug = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-") || "section";

export const joinPath = (root: string, rel: string) => `${root.replace(/\/+$/, "")}/${rel}`;

export async function copyRef(url: string, detail: string, toast: (t: string) => void) {
  await copyText(`${url}\n${detail}`);
  toast("Reference copied. Paste it to Claude.");
}
