import DOMPurify from "dompurify";
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: false });

/** Markdown to sanitised HTML. Task-list checkboxes get a data-i index so they can be toggled. */
export function renderMd(md: string) {
  let i = 0;
  const html = marked.parse(md, { async: false }) as string;
  const clean = DOMPurify.sanitize(html, { ADD_ATTR: ["data-i"] });
  return clean.replace(/<input([^>]*?)type="checkbox"([^>]*?)>/g, (_m, a, b) => {
    const s = `<input${a}type="checkbox"${b.replace(/\sdisabled=""/, "")} data-i="${i}">`;
    i++;
    return s;
  });
}

/** Flip the nth "- [ ]" item in a markdown string. */
export function toggleCheck(md: string, n: number) {
  let i = -1;
  return md.replace(/^(\s*[-*] \[)( |x|X)(\])/gm, (m, a, c, b) => {
    i++;
    return i === n ? a + (c === " " ? "x" : " ") + b : m;
  });
}
