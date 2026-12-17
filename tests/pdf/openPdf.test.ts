import { openPdf } from "../../src/pdf/openPdf";
import { fx } from "../helpers";

test("countOnly gives the page count without loading page 1 first", async () => {
  const full = await openPdf(fx("arabic-book.pdf"));
  const count = await openPdf(fx("arabic-book.pdf"), undefined, { countOnly: true });
  expect(count.numPages).toBe(full.numPages);
  await Promise.all([full.loadingTask.destroy(), count.loadingTask.destroy()]);
});

test("a file that isn't a PDF still fails with countOnly", async () => {
  await expect(openPdf(new TextEncoder().encode("not a pdf"), undefined, { countOnly: true })).rejects.toThrow();
});
