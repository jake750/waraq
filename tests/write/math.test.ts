import { expect, test } from "vitest";
import { mathLine, toMathML } from "../../src/write/math";

test("an equation as plain characters", () => {
  expect(mathLine("x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}")).toBe("x = (− b ± √(b² − 4ac))/(2a)");
  expect(mathLine("\\sum_{i=1}^{n} i")).toBe("∑ᵢ₌₁ⁿi");
  expect(mathLine("\\sqrt[3]{8}")).toBe("³√8");
  expect(mathLine("x_i^2")).toBe("xᵢ²");
});

test("an equation as MathML, whatever is typed", () => {
  expect(toMathML("\\frac{1}{2}")).toContain("<mfrac><mn>1</mn><mn>2</mn></mfrac>");
  expect(toMathML("\\lim_{x \\to 0}")).toContain("<munder>");
  expect(toMathML("x_i^2")).toContain("<msubsup><mi>x</mi><mi>i</mi><mn>2</mn></msubsup>");
  expect(toMathML("<img src=x>")).not.toContain("<img");
  for (const odd of ["", "{", "}", "^", "_{", "\\", "\\frac", "\\sqrt[", "}}{{^^", "\\left( a \\right)", "سرعة = \\frac{م}{ز}"]) expect(toMathML(odd)).toMatch(/^<math/);
});
