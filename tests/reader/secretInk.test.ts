import { describe, expect, it } from "vitest";
import { secretTap, SECRET_TAP_GAP_MS, SECRET_TAPS, type TapAction, type TapStreak } from "../../src/reader/secretInk";
import { nightPixels, toneColours } from "../../src/reader/night";

/** Taps `count` times, `gap` ms apart, and returns what each did. */
function taps(count: number, gap: number, from: TapStreak = { n: 0, at: 0 }): TapAction[] {
  let s = from;
  const out: TapAction[] = [];
  for (let i = 0; i < count; i++) {
    const r = secretTap(s, 1000 + i * gap);
    s = r.s;
    out.push(r.action);
  }
  return out;
}

describe("secret ink taps", () => {
  it("ten quick taps: four switch the colour, then quiet, then a wobble, then the ink", () => {
    expect(taps(SECRET_TAPS, 250)).toEqual(["cycle", "cycle", "cycle", "cycle", "wait", "wait", "hint", "hint", "hint", "unlock"]);
  });

  it("slow taps always just switch the colour", () => {
    expect(taps(12, SECRET_TAP_GAP_MS + 1).every((a) => a === "cycle")).toBe(true);
  });

  it("a pause starts the count again, and so does finding the ink", () => {
    let s = secretTap({ n: 8, at: 0 }, 5000).s;
    expect(s.n).toBe(1);
    s = secretTap({ n: 9, at: 0 }, 100).s;
    expect(s.n).toBe(0);
  });
});

describe("secret ink colours", () => {
  const secret = { level: 1 as const, warm: false, sepia: true, secret: true };

  it("turns white paper cream and black ink burnt brown", () => {
    const px = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]);
    nightPixels(px, 2, 0, secret);
    expect([...px.slice(0, 3)]).toEqual([247, 234, 204]);
    expect([...px.slice(4, 7)]).toEqual([104, 50, 16]);
  });

  it("the menu swatch matches the page and differs from plain sepia", () => {
    expect(toneColours(secret)).toEqual({ paper: "rgb(247, 234, 204)", ink: "rgb(104, 50, 16)" });
    expect(toneColours({ level: 1, warm: false, sepia: true })).not.toEqual(toneColours(secret));
  });
});
