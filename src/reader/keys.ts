// The reader's keyboard: which action a key press asks for. Pure, so the whole map is tested
// (tests/reader/keys.test.ts); Reader.tsx runs the action.

export type ReaderKey = { key: string; code: string; ctrl: boolean; meta: boolean; shift: boolean; alt: boolean };

export type ReaderAction =
  | "help"
  | "zoomIn"
  | "zoomOut"
  | "fitWidth"
  | "fitPage"
  | "actualSize"
  | "find"
  | "findNext"
  | "findPrev"
  | "goToPage"
  | "print"
  | "bookmark"
  | "next"
  | "prev"
  | "first"
  | "last"
  | "screenDown"
  | "screenUp"
  | "lineDown"
  | "lineUp"
  | "selectPage"
  | "rotate"
  | "fullscreen"
  | "night"
  | "historyBack"
  | "historyForward"
  | "escape";

/**
 * The action for a key press, or null when the reader leaves it alone. `rtl`: the arrows follow
 * the reading direction (→ goes back in an Arabic book). `single`: PageUp/PageDown turn the page;
 * in a scrolling view they scroll a screen. ↑/↓ scroll a little: the reader does it, since the
 * pages' scroller seldom has the keyboard focus the browser would need.
 */
export function readerAction(k: ReaderKey, o: { rtl: boolean; single: boolean }): ReaderAction | null {
  const mod = k.ctrl || k.meta;
  // Letters by key position (e.code), so the shortcuts work on an Arabic keyboard layout too.
  const letter = k.code.startsWith("Key") ? k.code.slice(3) : "";
  if (k.key === "?") return "help";
  if (mod && (k.key === "+" || k.key === "=")) return "zoomIn";
  if (mod && (k.key === "-" || k.key === "_")) return "zoomOut";
  if (mod && (k.key === "0" || k.code === "Digit0")) return "fitWidth";
  if (mod && (k.key === "1" || k.code === "Digit1")) return "actualSize";
  if (mod && (k.key === "2" || k.code === "Digit2")) return "fitPage";
  if (mod && letter === "F") return "find";
  if (mod && letter === "G") return "goToPage";
  if (mod && letter === "P") return "print";
  if (mod && letter === "D") return "bookmark";
  // Ctrl+A takes the page's text, not every button and label of the app.
  if (mod && letter === "A" && !k.shift) return "selectPage";
  if (k.key === "F3") return k.shift ? "findPrev" : "findNext";
  // Ctrl+Home / Ctrl+End: the first and last page, as in every document app.
  if (mod && !k.alt && k.key === "Home") return "first";
  if (mod && !k.alt && k.key === "End") return "last";
  // Alt+← / Alt+→: back and forward through jumps, as in a browser (whatever the reading direction).
  if (k.alt && !mod && k.key === "ArrowLeft") return "historyBack";
  if (k.alt && !mod && k.key === "ArrowRight") return "historyForward";
  if (mod || k.alt) return null;
  if (k.key === "ArrowRight") return o.rtl ? "prev" : "next";
  if (k.key === "ArrowLeft") return o.rtl ? "next" : "prev";
  if (k.key === "Home") return "first";
  if (k.key === "End") return "last";
  if (k.key === "PageDown") return o.single ? "next" : "screenDown";
  if (k.key === "PageUp") return o.single ? "prev" : "screenUp";
  if (k.key === "ArrowDown") return "lineDown";
  if (k.key === "ArrowUp") return "lineUp";
  if (k.key === " ") return k.shift ? "screenUp" : "screenDown";
  if (k.key === "F11") return "fullscreen";
  if (letter === "N") return "night";
  if (letter === "R" && !k.shift) return "rotate";
  if (k.key === "Escape") return "escape";
  return null;
}
