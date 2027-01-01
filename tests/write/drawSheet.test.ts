// @vitest-environment happy-dom
import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import DrawSheet from "../../src/write/DrawSheet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

test("the words lose the focus, so the on-screen keyboard leaves the sheet its room", () => {
  const words = document.createElement("textarea");
  const host = document.createElement("div");
  document.body.append(words, host);
  words.focus();
  expect(document.activeElement).toBe(words);
  const root = createRoot(host);
  act(() => root.render(h(DrawSheet, { start: null, onDone: () => {}, onClose: () => {} })));
  expect(document.activeElement).toBe(document.querySelector(".dw"));
  act(() => root.unmount());
});
