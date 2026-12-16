import { REFLOW_SIZES, stepSize } from "../../src/reader/ReflowView";

test("text size steps up and down and stops at the ends", () => {
  expect(stepSize(1, 1)).toBe(1.125);
  expect(stepSize(1, -1)).toBe(0.875);
  expect(stepSize(REFLOW_SIZES[0], -1)).toBe(REFLOW_SIZES[0]);
  expect(stepSize(REFLOW_SIZES.at(-1)!, 1)).toBe(REFLOW_SIZES.at(-1));
  // A saved size between steps goes to the next step.
  expect(stepSize(1.05, 1)).toBe(1.25);
});

test("the reading view copies its paragraphs, a blank line apart", async () => {
  const { reflowText } = await import("../../src/reader/ReflowView");
  const para = (text: string) => ({ text, rtl: false, heading: false }) as never;
  expect(reflowText([{ paras: [para("One"), para("Two")] }, { paras: [] }, { paras: [para("Three")] }])).toBe("One\n\nTwo\n\nThree");
});
