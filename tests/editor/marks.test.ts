
test("polygons and polylines measure their area and length", async () => {
  const { polyArea, polyLabel, polyLength } = await import("../../src/editor/marks");
  // A 1 in × 2 in rectangle.
  const box: [number, number][] = [[0, 0], [72, 0], [72, 144], [0, 144]];
  expect(polyArea(box)).toBe(72 * 144);
  expect(polyLength(box, true)).toBe(72 * 6);
  expect(polyLength(box, false)).toBe(72 * 4);
  expect(polyLabel(box, true, "in")).toBe("2.00 in²");
  expect(polyLabel(box, true, "cm")).toBe("12.9 cm²");
  expect(polyLabel(box, false, "cm")).toBe("10.2 cm");
});
