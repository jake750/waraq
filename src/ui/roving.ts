// Arrow keys inside a toolbar or radio group (WAI-ARIA): ←/→ (mirrored in RTL), ↑/↓ for vertical
// groups, Home/End to the ends. The group becomes one Tab stop once it has been entered.

/** Where a key moves focus among `n` items from `i` (wrapping); null when the key isn't one of ours. */
export function rovingIndex(key: string, i: number, n: number, rtl: boolean): number | null {
  if (n <= 0) return null;
  const fwd = rtl ? "ArrowLeft" : "ArrowRight";
  const back = rtl ? "ArrowRight" : "ArrowLeft";
  if (key === fwd || key === "ArrowDown") return (i + 1) % n;
  if (key === back || key === "ArrowUp") return (i - 1 + n) % n;
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  return null;
}

const ITEMS = 'button:not([disabled]), [role="radio"]:not([aria-disabled="true"])';

/** onKeyDown for a toolbar or radiogroup element: moves focus between its enabled buttons. */
export function onRovingKey(e: React.KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(ITEMS)].filter((el) => el.offsetParent !== null || el === document.activeElement);
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
  const to = rovingIndex(e.key, i, items.length, rtl);
  if (to === null) return;
  e.preventDefault();
  e.stopPropagation();
  focusOnly(items, to);
}

/** onFocus (capture) for the same element: the focused item keeps the Tab stop, the others drop it. */
export function onRovingFocus(e: React.FocusEvent<HTMLElement>) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(ITEMS)];
  const i = items.indexOf(e.target as HTMLElement);
  if (i >= 0) items.forEach((el, k) => (el.tabIndex = k === i ? 0 : -1));
}

function focusOnly(items: HTMLElement[], i: number) {
  items.forEach((el, k) => (el.tabIndex = k === i ? 0 : -1));
  items[i].focus();
}

type Box = { left: number; top: number; right: number; bottom: number };

/**
 * For a grid that wraps (the tools, two columns or one): the item an arrow key lands on,
 * by where things are on screen. `dir` is the screen direction (callers mirror ←/→ for RTL
 * themselves only if they want reading order; on screen, left is left).
 */
export function nearestInDirection(boxes: readonly Box[], i: number, dir: "up" | "down" | "left" | "right"): number | null {
  const a = boxes[i];
  if (!a) return null;
  const ax = (a.left + a.right) / 2;
  const ay = (a.top + a.bottom) / 2;
  let best: number | null = null;
  let score = Infinity;
  boxes.forEach((b, k) => {
    if (k === i) return;
    const bx = (b.left + b.right) / 2;
    const by = (b.top + b.bottom) / 2;
    const ok = dir === "down" ? b.top >= a.bottom - 1 : dir === "up" ? b.bottom <= a.top + 1 : dir === "left" ? bx < ax - 1 && Math.abs(by - ay) < (a.bottom - a.top) / 2 : bx > ax + 1 && Math.abs(by - ay) < (a.bottom - a.top) / 2;
    if (!ok) return;
    // Mostly along the key's direction, then the least sideways.
    const along = dir === "down" || dir === "up" ? Math.abs(by - ay) : Math.abs(bx - ax);
    const across = dir === "down" || dir === "up" ? Math.abs(bx - ax) : Math.abs(by - ay);
    const s = along + across * 2;
    if (s < score) {
      score = s;
      best = k;
    }
  });
  return best;
}
