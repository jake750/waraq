import { createLucideIcon } from "lucide-react";

/**
 * Editor tool icons that lucide lacks, drawn on its 24px grid with its stroke so they sit with the
 * rest of the toolbar.
 */

/** Wavy underline: the Underline icon's letter over a wave in place of its line. */
export const WavyUnderline = createLucideIcon("wavy-underline", [
  ["path", { d: "M7 3v6a5 5 0 0 0 10 0V3", key: "u" }],
  ["path", { d: "M3 20c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0", key: "wave" }],
]);

/** Insert text: a line of words with a gap, and the proofreader's caret under it. */
export const InsertCaret = createLucideIcon("insert-caret", [
  ["path", { d: "M3 7h7", key: "a" }],
  ["path", { d: "M14 7h7", key: "b" }],
  ["path", { d: "m7 20 5-8 5 8", key: "caret" }],
]);

/** Replace text: words struck out, and the caret that brings their replacement. */
export const ReplaceText = createLucideIcon("replace-text", [
  ["path", { d: "M3 8h12", key: "strike" }],
  ["path", { d: "M5 4h8", key: "top" }],
  ["path", { d: "M5 12h8", key: "bottom" }],
  ["path", { d: "m14 21 3.5-6 3.5 6", key: "caret" }],
]);

/** Highlighter pen (freehand): a broad see-through stroke under the pen's tip. */
export const MarkerPen = createLucideIcon("marker-pen", [
  ["path", { d: "M3 19c3-3 6-3 9 0s6 2 9-1", strokeWidth: 4.5, opacity: 0.4, key: "stroke" }],
  ["path", { d: "m14 3 5 5-6 6H9v-4z", key: "tip" }],
]);

/** Redact: lines of text with one blacked out. */
export const RedactBar = createLucideIcon("redact-bar", [
  ["path", { d: "M4 5h16", key: "a" }],
  ["rect", { x: "3", y: "9.5", width: "18", height: "5", rx: "1", fill: "currentColor", key: "bar" }],
  ["path", { d: "M4 19h10", key: "b" }],
]);

/** Initials: the letters A and B, as a person writes them beside a clause. */
export const Initials = createLucideIcon("initials", [
  ["path", { d: "m2.5 18 4-12 4 12", key: "a" }],
  ["path", { d: "M4 13.5h5", key: "a-bar" }],
  ["path", { d: "M14 6v12h4a3 3 0 0 0 0-6h-4h3a3 3 0 0 0 0-6z", key: "b" }],
]);
