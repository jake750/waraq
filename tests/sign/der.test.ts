import { describe, expect, it } from "vitest";
import { content, DerError, equal, oid, parse, text, time, whole } from "../../src/sign/der";

const b = (...xs: number[]) => new Uint8Array(xs);

describe("der", () => {
  it("parses a sequence and its children with their offsets", () => {
    // SEQUENCE { INTEGER 5, UTF8String "hi" }
    const bytes = b(0x30, 0x07, 0x02, 0x01, 0x05, 0x0c, 0x02, 0x68, 0x69);
    const n = parse(bytes);
    expect(n.tag).toBe(0x30);
    expect(n.kids.map((k) => k.tag)).toEqual([0x02, 0x0c]);
    expect(text(bytes, n.kids[1])).toBe("hi");
    expect(equal(whole(bytes, n), bytes)).toBe(true);
  });
  it("reads long lengths and indefinite lengths", () => {
    const long = new Uint8Array([0x04, 0x81, 0x80, ...new Array(128).fill(7)]);
    expect(content(long, parse(long))).toHaveLength(128);
    // constructed OCTET STRING, indefinite: "ab" + "c"
    const ind = b(0x24, 0x80, 0x04, 0x02, 0x61, 0x62, 0x04, 0x01, 0x63, 0x00, 0x00);
    const n = parse(ind);
    expect(n.end).toBe(ind.length);
    expect(new TextDecoder().decode(content(ind, n))).toBe("abc");
  });
  it("decodes object identifiers", () => {
    // 1.2.840.113549 (RSA)
    const bytes = b(0x06, 0x06, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d);
    expect(oid(bytes, parse(bytes))).toBe("1.2.840.113549");
  });
  it("reads UTC and generalized times", () => {
    const utc = new TextEncoder().encode("261215093000Z");
    const t1 = time(new Uint8Array([0x17, utc.length, ...utc]), parse(new Uint8Array([0x17, utc.length, ...utc])));
    expect(t1?.toISOString()).toBe("2026-12-15T09:30:00.000Z");
    const gen = new TextEncoder().encode("20261215123000+0300");
    const gb = new Uint8Array([0x18, gen.length, ...gen]);
    expect(time(gb, parse(gb))?.toISOString()).toBe("2026-12-15T09:30:00.000Z");
  });
  it("refuses truncated input", () => {
    expect(() => parse(b(0x30, 0x05, 0x02))).toThrow(DerError);
  });
});
