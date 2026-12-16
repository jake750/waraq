// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { byLocal, childrenOf, localName } from "../../src/convert/xml";

const doc = new DOMParser().parseFromString(
  '<office:document xmlns:office="urn:o" xmlns:text="urn:t"><office:body><text:p>a</text:p><text:h>b</text:h><text:p>c</text:p></office:body></office:document>',
  "application/xml",
);

describe("xml lookups", () => {
  it("names elements without their prefix", () => {
    expect(localName(doc.documentElement)).toBe("document");
  });
  it("finds elements by local name anywhere", () => {
    expect(byLocal(doc, "p").map((e) => e.textContent)).toEqual(["a", "c"]);
  });
  it("lists direct children, all or by name", () => {
    const body = byLocal(doc, "body")[0];
    expect(childrenOf(body)).toHaveLength(3);
    expect(childrenOf(body, "h").map((e) => e.textContent)).toEqual(["b"]);
  });
});
