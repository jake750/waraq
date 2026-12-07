import { countAt, turnTo } from "../../src/ui/useFlip";

test("a page turns the short way round", () => {
  expect(turnTo(0, 90)).toBe(90);
  expect(turnTo(270, 0)).toBe(360); // on to 360, not back through 180
  expect(turnTo(360, 270)).toBe(270);
  expect(turnTo(90, 90)).toBe(90);
  expect(turnTo(-90, 180)).toBe(-180);
});

test("count-up eases out and lands on the target", () => {
  expect(countAt(40, 0)).toBe(0);
  expect(countAt(40, 0.5)).toBeGreaterThan(20); // ease-out: past half at half time
  expect(countAt(40, 1)).toBe(40);
  expect(countAt(40, 3)).toBe(40);
});
