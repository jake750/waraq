// @vitest-environment happy-dom
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Maximize, FileOutput } from "lucide-react";
import MoreMenu from "../../src/reader/MoreMenu";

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

function render() {
  const full = vi.fn();
  const convert = vi.fn();
  const onClose = vi.fn();
  const items = [
    { label: "Full screen", icon: Maximize, run: full },
    { label: "Convert", icon: FileOutput, run: convert },
  ];
  act(() => root.render(h(MoreMenu, { items, onClose })));
  return { full, convert, onClose, buttons: [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')] };
}

test("lists every action and focuses the first", () => {
  const { buttons } = render();
  expect(buttons.map((b) => b.textContent)).toEqual(["Full screen", "Convert"]);
  expect(document.activeElement).toBe(buttons[0]);
});

test("choosing an action closes the menu and runs it", () => {
  const { buttons, convert, full, onClose } = render();
  act(() => buttons[1].click());
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(convert).toHaveBeenCalledTimes(1);
  expect(full).not.toHaveBeenCalled();
});

test("Escape and a tap outside close it", () => {
  const { onClose } = render();
  act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
  act(() => host.querySelector<HTMLElement>(".tone-scrim")!.click());
  expect(onClose).toHaveBeenCalledTimes(2);
});

test("Home, End and a first letter move between rows", () => {
  const onClose = vi.fn();
  const items = [
    { label: "Bookmark", run: vi.fn() },
    { label: "Copy text", run: vi.fn() },
    { label: "Convert", run: vi.fn() },
    { label: "Print", run: vi.fn() },
  ];
  act(() => root.render(h(MoreMenu, { items, onClose })));
  const rows = [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const press = (key: string) => act(() => void (document.activeElement ?? rows[0]).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
  press("End");
  expect(document.activeElement).toBe(rows[3]);
  press("Home");
  expect(document.activeElement).toBe(rows[0]);
  press("c");
  expect(document.activeElement).toBe(rows[1]);
  press("c");
  expect(document.activeElement).toBe(rows[2]);
});

test("a choice is a radio, a toggle is a checkbox", () => {
  const items = [
    { label: "Two pages", run: vi.fn(), checked: true, group: 1 },
    { label: "Cover page alone", run: vi.fn(), checked: false, toggle: true, group: 1.5 },
  ];
  act(() => root.render(h(MoreMenu, { items, onClose: vi.fn() })));
  expect(host.querySelector('[role="menuitemradio"]')?.textContent).toBe("Two pages");
  const box = host.querySelector('[role="menuitemcheckbox"]');
  expect(box?.textContent).toBe("Cover page alone");
  expect(box?.getAttribute("aria-checked")).toBe("false");
  expect(host.querySelectorAll('[role="separator"]')).toHaveLength(1);
});
