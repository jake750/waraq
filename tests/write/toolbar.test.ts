// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { drawsIn } from "../../src/write/fonts";
import { keepFocus } from "../../src/write/parts";

const press = (html: string, pick: string) => {
  const bar = document.createElement("div");
  bar.innerHTML = html;
  const preventDefault = vi.fn();
  const e = { target: bar.querySelector(pick), pointerType: "mouse", preventDefault };
  keepFocus.onPointerDown(e as unknown as React.PointerEvent);
  keepFocus.onMouseDown(e as unknown as React.MouseEvent);
  return preventDefault.mock.calls.length;
};

describe("a toolbar over the text", () => {
  it("leaves the focus in the text when a button is pressed", () => {
    expect(press("<button><svg></svg></button>", "svg")).toBe(2);
  });
  it.each(["<input>", "<select><option>a</option></select>", "<textarea></textarea>", "<label>a</label>"])("lets %s be used", (html) => {
    expect(press(html, "*")).toBe(0);
  });
});

describe("which letters a face has", () => {
  // A device with one Arabic face ("Amiri") and one Latin face ("Georgia").
  const own: Record<string, RegExp> = { Amiri: /./u, Georgia: /[a-z]/i };
  const width = (font: string, text: string) => {
    const [first, fallback = first] = font.split(", ");
    const name = first.replace(/"/g, "");
    return own[name]?.test(text) ? name.length * 100 : fallback.length;
  };
  it("tells a face with Arabic from one without, and from one that is not there", () => {
    expect(drawsIn("Amiri", "أبجد", width)).toBe(true);
    expect(drawsIn("Georgia", "أبجد", width)).toBe(false);
    expect(drawsIn("Georgia", "abc", width)).toBe(true);
    expect(drawsIn("Nowhere", "abc", width)).toBe(false);
  });
});
