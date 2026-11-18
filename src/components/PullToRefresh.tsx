import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useUI } from "../store";
import { cx } from "./ui";

const TRIGGER = 64; // px of (damped) pull that triggers a reload
const MAX = 96;

/** Something between the touch and the page is scrolled down, so a downward drag scrolls it. */
const insideScrolled = (el: Element | null) => {
  for (let n = el; n && n !== document.body; n = n.parentElement)
    if (n.scrollTop > 0) return true;
  return false;
};

/**
 * Pull down at the top of the page to reload from data.db (Live mode only). iOS home-screen
 * apps have no native pull-to-refresh, and the browser's own one reloads the whole app;
 * this one keeps the current view and just fetches a fresh snapshot.
 */
export function PullToRefresh() {
  const { source, reloadFromServer } = useUI();
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const live = source.mode === "server";

  useEffect(() => {
    if (!live) return;
    let startY: number | null = null;
    let startX = 0;
    let dist = 0;
    const reset = () => {
      startY = null;
      dist = 0;
      setPull(0);
    };
    const start = (e: TouchEvent) => {
      const target = e.target as Element;
      // Modals, drawers and the command palette are portals outside #root: never pull there.
      const inPage = document.getElementById("root")?.contains(target);
      if (busyRef.current || e.touches.length !== 1 || window.scrollY > 0 || !inPage) return;
      if (insideScrolled(target)) return;
      startY = e.touches[0].clientY;
      startX = e.touches[0].clientX;
      dist = 0;
    };
    const move = (e: TouchEvent) => {
      if (startY == null) return;
      const dy = e.touches[0].clientY - startY;
      const dx = Math.abs(e.touches[0].clientX - startX);
      // Sideways (board columns scroll horizontally) or upward: not a pull.
      if (dy <= 0 || dx > dy || window.scrollY > 0) return reset();
      dist = Math.min(dy * 0.5, MAX);
      setPull(dist);
    };
    const end = async () => {
      if (startY == null) return;
      const d = dist;
      startY = null;
      dist = 0;
      if (d < TRIGGER) return setPull(0);
      busyRef.current = true;
      setBusy(true);
      setPull(TRIGGER);
      try {
        await reloadFromServer();
      } finally {
        busyRef.current = false;
        setBusy(false);
        setPull(0);
      }
    };
    const opts = { passive: true } as const;
    window.addEventListener("touchstart", start, opts);
    window.addEventListener("touchmove", move, opts);
    window.addEventListener("touchend", end, opts);
    window.addEventListener("touchcancel", reset, opts);
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", reset);
    };
  }, [live, reloadFromServer]);

  if (!live || (!pull && !busy)) return null;
  const ready = pull >= TRIGGER;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center"
      style={{ transform: `translateY(${pull - 8}px)` }}
    >
      <div
        className={cx(
          "grid size-9 place-items-center rounded-full border border-line bg-panel shadow-card",
          ready ? "text-accent" : "text-muted",
        )}
        style={{ opacity: Math.min(1, pull / TRIGGER) }}
      >
        <RefreshCw
          size={16}
          className={cx(busy && "animate-spin")}
          style={busy ? undefined : { transform: `rotate(${(pull / TRIGGER) * 270}deg)` }}
        />
        <span className="sr-only">
          {busy ? "Reloading from data.db" : ready ? "Release to reload" : "Pull to reload"}
        </span>
      </div>
    </div>
  );
}
