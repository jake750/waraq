import type { Tool } from "./EditorPage";

/**
 * One-letter shortcuts for the editor's common tools, by key position (KeyboardEvent.code), so
 * they work on an Arabic keyboard layout too. Shown in each tool's tooltip and in the "?" list.
 */
export const TOOL_KEYS: Partial<Record<Tool, string>> = {
  select: "V",
  highlight: "H",
  underline: "U",
  strike: "S",
  ink: "P",
  marker: "M",
  eraser: "E",
  rect: "R",
  ellipse: "O",
  line: "L",
  arrow: "A",
  text: "T",
  note: "N",
};

/** The tool a key press picks (no modifier keys held), or null. */
export function toolForKey(code: string, mods: { ctrl: boolean; meta: boolean; alt: boolean }): Tool | null {
  if (mods.ctrl || mods.meta || mods.alt || !code.startsWith("Key")) return null;
  const letter = code.slice(3);
  const hit = Object.entries(TOOL_KEYS).find(([, k]) => k === letter);
  return hit ? (hit[0] as Tool) : null;
}

/** A tool's tooltip: its name, and its key when it has one ("Pen (P)"). */
export const toolTitle = (label: string, tool: Tool): string => (TOOL_KEYS[tool] ? `${label} (${TOOL_KEYS[tool]})` : label);
