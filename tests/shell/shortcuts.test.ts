import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/platform", () => ({ isMac: () => false, isAndroid: () => false, isDesktop: () => true }));
const { dict } = await import("../../src/i18n");
const { editorShortcuts, readerShortcuts, toolKeyRows } = await import("../../src/shell/Shortcuts");
const { TOOL_KEYS } = await import("../../src/editor/toolKeys");

const keysOf = (sections: { rows: [string[], string][] }[]) => sections.flatMap((s) => s.rows.flatMap(([k]) => k));

describe("shortcut lists", () => {
  it("list the reader's keys from keys.ts", () => {
    const keys = keysOf(readerShortcuts(dict.en));
    for (const k of ["Ctrl G", "Ctrl 1", "Ctrl 2", "Ctrl F", "F3", "Space", "Alt ←", "Ctrl D", "Ctrl P", "Ctrl O", "Ctrl W", "F11", "N", "?", "↓", "PgDn"])
      expect(keys).toContain(k);
  });
  it("list every tool letter in the editor", () => {
    const names = Object.fromEntries(Object.keys(TOOL_KEYS).map((k) => [k, k]));
    const keys = keysOf(editorShortcuts(dict.en, toolKeyRows(names)));
    for (const letter of Object.values(TOOL_KEYS)) expect(keys).toContain(letter);
  });
  it("have a label for every row in both languages", () => {
    for (const lang of ["en", "ar"] as const)
      for (const s of readerShortcuts(dict[lang])) for (const [, label] of s.rows) expect(label).toBeTruthy();
  });
});
