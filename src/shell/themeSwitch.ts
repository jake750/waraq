// Smooth light/dark switch: the new theme is revealed by a circle that grows from where the user
// pressed (View Transitions API), over a still picture of the old theme. Instant, clean swap when the
// API is missing or the user asked for less motion. CSS lives in styles/components.css (theme switch).

export type Theme = "light" | "dark";
export type Point = { x: number; y: number };

type ViewTransitionLike = { ready: Promise<void>; finished: Promise<void> };
type DocWithVT = Document & { startViewTransition?: (update: () => void) => ViewTransitionLike };

/** How long a press still counts as "the click that asked for this" (the theme applies in a React effect). */
const PRESS_WINDOW_MS = 1500;

const root = () => document.documentElement;

export const reducedMotion = (): boolean =>
  root().dataset.motion === "reduce" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

let lastPress: (Point & { at: number }) | null = null;

/** Remember where the user last pressed (capture phase, so nothing can swallow it). Returns a cleanup. */
export function trackLastPress(): () => void {
  const onDown = (e: PointerEvent) => {
    lastPress = { x: e.clientX, y: e.clientY, at: performance.now() };
  };
  window.addEventListener("pointerdown", onDown, true);
  return () => window.removeEventListener("pointerdown", onDown, true);
}

/** Where the circle starts: the given point, else a recent press, else the screen centre. */
export function originOf(
  from: Point | undefined,
  press: (Point & { at: number }) | null,
  now: number,
  view: { w: number; h: number },
): Point {
  if (from) return from;
  if (press && now - press.at < PRESS_WINDOW_MS) return { x: press.x, y: press.y };
  return { x: view.w / 2, y: view.h / 2 };
}

/** Radius to the farthest corner, so the circle ends exactly when the screen is covered. */
export const revealRadius = (p: Point, view: { w: number; h: number }) =>
  Math.ceil(Math.hypot(Math.max(p.x, view.w - p.x), Math.max(p.y, view.h - p.y)));

/** Make the browser compute the new colours now, while transitions are still off, so none fades afterwards. */
const commitStyles = () => void getComputedStyle(root()).color;

let switchId = 0;

/**
 * Apply a theme. Animated only when a theme was already showing and it changes; `instant` for the first
 * apply. `from` overrides the origin (an OS change passes the centre). Resolves when the reveal is over.
 */
export function applyTheme(theme: Theme, opts: { instant?: boolean; from?: Point } = {}): Promise<void> {
  const el = root();
  const apply = () => {
    el.setAttribute("data-theme", theme);
    // Browser and system chrome (address bar, task switcher) take the desk colour (--bg) too.
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0f1117" : "#f2f1ee");
  };
  const before = el.getAttribute("data-theme");
  const doc = document as DocWithVT;
  if (opts.instant || !before || before === theme || reducedMotion() || !doc.startViewTransition) {
    // Transitions off for one frame, so buttons with a colour transition don't fade on their own
    el.dataset.themeSwitch = "";
    apply();
    commitStyles();
    delete el.dataset.themeSwitch;
    return Promise.resolve();
  }
  const view = { w: innerWidth, h: innerHeight };
  const p = originOf(opts.from, lastPress, performance.now(), view);
  el.style.setProperty("--theme-x", `${p.x}px`);
  el.style.setProperty("--theme-y", `${p.y}px`);
  el.style.setProperty("--theme-r", `${revealRadius(p, view)}px`);
  el.dataset.themeSwitch = "";
  // A second press while one runs skips the first; only the latest may clear the attribute
  const id = ++switchId;
  const vt = doc.startViewTransition(apply);
  vt.ready.catch(() => {});
  return vt.finished
    .catch(() => {})
    .then(() => {
      if (id !== switchId) return;
      commitStyles();
      delete el.dataset.themeSwitch;
    });
}
