// @vitest-environment happy-dom
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import PageJump from "../../src/reader/PageJump";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const setValue = (el: HTMLInputElement, v: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};

function render(current = 4, total = 20) {
  const onGo = vi.fn();
  const onClose = vi.fn();
  act(() => root.render(h(PageJump, { current, total, onGo, onClose })));
  const slider = host.querySelector<HTMLInputElement>('input[type="range"]')!;
  const box = host.querySelector<HTMLInputElement>(".page-jump-type input")!;
  return { onGo, onClose, slider, box };
}

test("the slider starts on the current page and has focus", () => {
  const { slider } = render(4, 20);
  expect(slider.value).toBe("4");
  expect(slider.max).toBe("20");
  expect(document.activeElement).toBe(slider);
});

test("dragging shows the page, letting go goes there", () => {
  const { slider, onGo } = render(4, 20);
  act(() => setValue(slider, "12"));
  expect(host.querySelector("output")!.textContent).toBe("12 / 20");
  expect(onGo).not.toHaveBeenCalled();
  act(() => slider.dispatchEvent(new Event("pointerup", { bubbles: true })));
  expect(onGo).toHaveBeenCalledWith(12);
});

test("a typed page (Arabic digits too) goes there and closes; out of range is clamped", () => {
  const { box, onGo, onClose } = render(4, 20);
  act(() => setValue(box, "١٥"));
  act(() => box.form!.requestSubmit());
  expect(onGo).toHaveBeenLastCalledWith(15);
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => setValue(box, "99"));
  act(() => box.form!.requestSubmit());
  expect(onGo).toHaveBeenLastCalledWith(20);
});

test("the slider runs the way the document reads, whatever the app's language", () => {
  act(() => root.render(h(PageJump, { current: 1, total: 9, rtl: true, onGo: vi.fn(), onClose: vi.fn() })));
  expect(host.querySelector('input[type="range"]')!.getAttribute("dir")).toBe("rtl");
  act(() => root.render(h(PageJump, { current: 1, total: 9, rtl: false, onGo: vi.fn(), onClose: vi.fn() })));
  expect(host.querySelector('input[type="range"]')!.getAttribute("dir")).toBe("ltr");
});
