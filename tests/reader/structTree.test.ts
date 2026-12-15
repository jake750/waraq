// @vitest-environment happy-dom
import { ariaFor, buildStructTree, type StructNode } from "../../src/reader/structTree";
import { openPdf } from "../../src/pdf/openPdf";
import { fx } from "../helpers";

test("PDF structure roles map to ARIA roles", () => {
  expect(ariaFor("H2")).toEqual({ role: "heading", level: 2 });
  expect(ariaFor("P")).toEqual({ role: "paragraph" });
  expect(ariaFor("TD")).toEqual({ role: "cell" });
  expect(ariaFor("NonStruct")).toBeNull();
});

test("the tree owns the text spans in order, figures read by their alt text, missing content skipped", () => {
  const root: StructNode = {
    children: [
      {
        role: "Document",
        children: [
          { role: "H1", children: [{ type: "content", id: "mc0" }] },
          { role: "P", children: [{ role: "Span", children: [{ type: "content", id: "mc1" }] }, { type: "content", id: "gone" }] },
          { role: "Figure", alt: "خريطة المدينة", children: [{ type: "content", id: "mc2" }] },
        ],
      },
    ],
  };
  const el = buildStructTree(root, document, (id) => id !== "gone")!;
  const h = el.querySelector('[role="heading"]')!;
  expect(h.getAttribute("aria-level")).toBe("1");
  expect(h.querySelector("[aria-owns]")!.getAttribute("aria-owns")).toBe("mc0");
  expect(el.querySelector('[role="paragraph"]')!.querySelectorAll("[aria-owns]")).toHaveLength(1);
  const fig = el.querySelector('[role="img"]')!;
  expect(fig.getAttribute("aria-label")).toBe("خريطة المدينة");
  expect(fig.children).toHaveLength(0);
  expect(buildStructTree({ children: [{ role: "P", children: [{ type: "content", id: "x" }] }] }, document, () => false)).toBeNull();
});

test("a tagged fixture's tree points at the marked content of its text", async () => {
  const doc = await openPdf(fx("arabic-book.pdf"));
  const page = await doc.getPage(1);
  const tree = (await page.getStructTree()) as StructNode;
  const tc = await page.getTextContent({ includeMarkedContent: true } as never);
  const ids = new Set(tc.items.map((it) => (it as { id?: string }).id).filter(Boolean));
  const el = buildStructTree(tree, document, (id) => ids.has(id))!;
  expect(el.querySelector('[role="heading"]')).not.toBeNull();
  expect(el.querySelectorAll('[role="paragraph"]').length).toBeGreaterThan(0);
});
