import { readFileSync } from "node:fs";
import { redactionsFor } from "../../src/editor/findRedact";
import { openPdf } from "../../src/pdf/openPdf";
import { pageLayout } from "../../src/text/search";

test("every match becomes a redaction box over its words", async () => {
  const doc = await openPdf(new Uint8Array(readFileSync("fixtures/arabic-book.pdf")));
  const layouts = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => pageLayout(doc, i)));
  const marks = redactionsFor(layouts, "PDF");
  expect(marks.length).toBeGreaterThan(0);
  for (const m of marks) {
    expect(m).toMatchObject({ kind: "rect", redact: true, fill: 1 });
    if (m.kind === "rect") expect(m.b[0] - m.a[0]).toBeGreaterThan(5);
  }
  expect(redactionsFor(layouts, "   ")).toEqual([]);
  expect(redactionsFor(layouts, "لا يوجد هذا النص أبدا")).toEqual([]);
});
