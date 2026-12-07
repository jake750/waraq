import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/** How long a closing overlay stays mounted: --t-med (220ms) covers every exit in motion.css. */
export const EXIT_MS = 240;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

type Props = {
  show: boolean;
  children?: ReactNode;
  /** Dialogs: Tab stays inside, and focus goes back to what opened it once it has closed. */
  modal?: boolean;
};

/**
 * Keeps its children on screen while they leave: when `show` turns false the last children stay
 * mounted under `data-closing` (motion.css runs their exit animation), then unmount. Opening again
 * while closing cancels the exit. The wrapper is `display: contents`, so it adds no box.
 */
export default function Presence({ show, children, modal }: Props) {
  // Mounted from the first `show` until the exit animation is over (set during render, so the
  // closing frame is never skipped).
  const [mounted, setMounted] = useState(show);
  if (show && !mounted) setMounted(true);
  const last = useRef<ReactNode>(children);
  if (show) last.current = children;
  const opener = useRef<Element | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Remember the opener before the dialog takes focus (layout effect: before children's effects run).
  useLayoutEffect(() => {
    if (show && modal && !box.current?.contains(document.activeElement)) opener.current = document.activeElement;
  }, [show, modal]);

  useEffect(() => {
    if (show || !mounted) return;
    const done = () => {
      last.current = null;
      setMounted(false);
      const el = opener.current as HTMLElement | null;
      opener.current = null;
      if (modal && el?.isConnected && typeof el.focus === "function") el.focus({ preventScroll: true });
    };
    const id = setTimeout(done, reduced() ? 0 : EXIT_MS);
    return () => clearTimeout(id);
  }, [show, mounted, modal]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!modal || e.key !== "Tab" || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest("[hidden]"));
    if (!items.length) return;
    const first = items[0];
    const lastEl = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      lastEl.focus();
    } else if (!e.shiftKey && document.activeElement === lastEl) {
      e.preventDefault();
      first.focus();
    }
  };

  if (!mounted && !show) return null;
  return (
    <div ref={box} className="presence" data-closing={show ? undefined : ""} onKeyDown={modal ? onKeyDown : undefined}>
      {show ? children : last.current}
    </div>
  );
}
