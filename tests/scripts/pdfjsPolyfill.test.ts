import { expect, it } from "vitest";
// @ts-expect-error a plain build script without types
import { pdfjsLigatureFix, WITH_RESOLVERS } from "../../scripts/pdfjs-ligature-plugin.mjs";

it("gives old webviews Promise.withResolvers, in the page and in the worker", async () => {
  const fix = pdfjsLigatureFix().transform;
  const at = (f: string) => `/x/node_modules/pdfjs-dist/legacy/build/${f}`;
  expect(fix("a()", at("pdf.mjs"))!.code).toBe(`${WITH_RESOLVERS}a()`);
  expect(fix("textChunk.str.push(glyphUnicode);", at("pdf.worker.mjs"))!.code.startsWith(WITH_RESOLVERS)).toBe(true);

  class Old extends Promise<unknown> {}
  Object.defineProperty(Old, "withResolvers", { value: undefined, writable: true });
  new Function("Promise", WITH_RESOLVERS)(Old);
  const r = (Old as unknown as { withResolvers(): { promise: Promise<number>; resolve(v: number): void } }).withResolvers();
  r.resolve(7);
  expect(await r.promise).toBe(7);
});
