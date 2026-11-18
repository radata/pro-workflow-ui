import { useEffect, useState } from "react";

export type View = "overview" | "board" | "wikis" | "rules" | "sessions" | "commands" | "help";
export type Route = { view: View; parts: string[] };
const VIEWS: View[] = ["overview", "board", "wikis", "rules", "sessions", "commands", "help"];

const parse = (): Route => {
  const parts = location.hash
    .replace(/^#\/?/, "")
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent);
  const view = (VIEWS.includes(parts[0] as View) ? parts[0] : "overview") as View;
  return { view, parts: parts.slice(1) };
};
export const go = (view: View, ...parts: (string | number | null | undefined)[]) => {
  const p = parts.filter((x) => x != null && x !== "").map((x) => encodeURIComponent(String(x)));
  const h = "#/" + [view, ...p].join("/");
  if (location.hash !== h) location.hash = h;
};
export function useRoute() {
  const [r, setR] = useState(parse);
  useEffect(() => {
    const h = () => setR(parse());
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, []);
  return r;
}
