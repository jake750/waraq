import { loadToolOpts, saveToolOpts } from "../prefs";
import type { Tool } from "./EditorPage";

/**
 * The editor's toolbar keeps the tools people use most in sight and folds the rest into menus.
 * A slot is one button standing for several tools of one kind: it shows the tool last used there,
 * a press picks it, and a press while one of them is in hand opens the slot's menu.
 */
export type SlotId = "markup" | "pen" | "shape";
export const SLOTS: Record<SlotId, Tool[]> = {
  markup: ["highlight", "underline", "strike", "replace", "caret", "squiggly"],
  pen: ["ink", "marker"],
  shape: ["rect", "ellipse", "line", "arrow", "cloud", "polygon", "polyline", "measure"],
};
/** Tools found only in the Sign and More menus (beside their actions: signature, initials, attach). */
export const SIGN_TOOLS: Tool[] = ["date", "check", "cross", "dot"];
export const MORE_TOOLS: Tool[] = ["callout", "link", "field", "redact"];

export type SlotMemory = Record<SlotId, Tool>;
const FIRST: SlotMemory = { markup: "highlight", pen: "ink", shape: "rect" };

export const slotOf = (tool: Tool): SlotId | null => (Object.keys(SLOTS) as SlotId[]).find((s) => SLOTS[s].includes(tool)) ?? null;

/** The tool a slot's button stands for: the one in hand when it is of that slot, else the last used there. */
export const slotTool = (slot: SlotId, tool: Tool, last: SlotMemory): Tool => (SLOTS[slot].includes(tool) ? tool : last[slot]);

/** What pressing a slot's button does: open its menu when one of its tools is in hand, else pick its tool. */
export const slotPress = (slot: SlotId, tool: Tool, last: SlotMemory): "menu" | Tool => (SLOTS[slot].includes(tool) ? "menu" : last[slot]);

/** `last` after `tool` was picked: it becomes its slot's tool. */
export function remember(last: SlotMemory, tool: Tool): SlotMemory {
  const s = slotOf(tool);
  return s && last[s] !== tool ? { ...last, [s]: tool } : last;
}

/** The slots' last tools, as remembered between visits (anything unknown falls back to the first). */
export function loadSlots(): SlotMemory {
  const o = loadToolOpts("editorSlots", FIRST as Record<string, unknown>) as Record<string, unknown>;
  const out = { ...FIRST };
  for (const s of Object.keys(SLOTS) as SlotId[]) if (SLOTS[s].includes(o[s] as Tool)) out[s] = o[s] as Tool;
  return out;
}
export const saveSlots = (m: SlotMemory) => saveToolOpts("editorSlots", m);
