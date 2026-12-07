import { useLayoutEffect, useRef } from "react";

/** The shortest way round from the angle on screen to a new one (90 → 0 turns back 90°, not on 270°). */
export function turnTo(shown: number, target: number): number {
  const delta = ((((target - shown) % 360) + 540) % 360) - 180;
  return shown + delta;
}

/**
 * FLIP for a list: children marked `data-flip="<stable key>"` glide from where they were to where a
 * re-render put them (moved up, down, or into a new grid cell). Positions are taken relative to the
 * list, so scrolling between renders doesn't count as moving. Attach the returned ref to the list.
 */
export function useFlip<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const last = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const box = list.getBoundingClientRect();
    const reduce = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const now = new Map<string, { x: number; y: number }>();
    for (const el of list.querySelectorAll<HTMLElement>(":scope > [data-flip]")) {
      const r = el.getBoundingClientRect();
      const at = { x: r.left - box.left, y: r.top - box.top };
      now.set(el.dataset.flip!, at);
      const was = last.current.get(el.dataset.flip!);
      if (!was || reduce || typeof el.animate !== "function") continue;
      const dx = was.x - at.x;
      const dy = was.y - at.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 280,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      });
    }
    last.current = now;
  });
  return ref;
}

/** A number that counts up to `target` over `ms` (ease-out), for results worth a moment of attention. */
export function countAt(target: number, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return Math.round(target * (1 - Math.pow(1 - k, 3)));
}
