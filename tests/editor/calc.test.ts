import { evalExpr, formatNumber, parseCalc, parseFormat, runCalcs, toNumber, type CalcField } from "../../src/editor/calc";

test("the standard calculate scripts are read as data", () => {
  expect(parseCalc('AFSimple_Calculate("SUM", new Array ("price", "tax"));')).toEqual({ op: "SUM", fields: ["price", "tax"] });
  expect(parseCalc("AFSimple_Calculate('AVG', ['a','b']);")).toEqual({ op: "AVG", fields: ["a", "b"] });
  expect(parseCalc('AFSimple_Calculate("PRD", "qty, unit");')).toEqual({ op: "PRD", fields: ["qty", "unit"] });
  expect(parseCalc('/** BVCALC Unit\\ Price * Qty EVCALC **/ event.value = AFMakeNumber(getField("Unit Price").value) * 2')).toEqual({ expr: "Unit\\ Price * Qty" });
  // Custom scripts are not run, and not guessed at.
  expect(parseCalc("event.value = this.getField('a').value * 1.15;")).toBeNull();
  expect(parseCalc('AFSimple_Calculate("POW", new Array("a"));')).toBeNull();
});

test("number formats are read and applied", () => {
  const f = parseFormat('AFNumber_Format(2, 0, 0, 0, "$", true);')!;
  expect(f).toEqual({ decimals: 2, sep: 0, currency: "$", prepend: true });
  expect(formatNumber(1234.5, f)).toBe("$1,234.50");
  expect(formatNumber(-3, { decimals: 0, sep: 1, currency: " ر.س", prepend: false })).toBe("-3 ر.س");
  expect(formatNumber(1234.5, { decimals: 1, sep: 2, currency: "", prepend: false })).toBe("1.234,5");
  expect(formatNumber(0.1 + 0.2)).toBe("0.3");
});

test("values are read as numbers: Arabic digits, separators, empty as 0", () => {
  expect(toNumber("١٢٣")).toBe(123);
  expect(toNumber("$1,234.50")).toBe(1234.5);
  expect(toNumber("1.234,5")).toBe(1234.5);
  expect(toNumber("٣٫٥")).toBe(3.5);
  expect(toNumber("")).toBe(0);
  expect(toNumber("abc")).toBe(0);
  expect(toNumber(true)).toBe(0);
});

test("simplified notation: precedence, brackets, escaped names, bad input", () => {
  const v: Record<string, number> = { a: 2, b: 3, "Unit Price": 10 };
  const get = (n: string) => v[n] ?? 0;
  expect(evalExpr("a + b * 4", get)).toBe(14);
  expect(evalExpr("(a + b) * 4", get)).toBe(20);
  expect(evalExpr("Unit\\ Price * -a", get)).toBe(-20);
  expect(evalExpr("a / 0", get)).toBe(0);
  expect(evalExpr("a + ", get)).toBeNull();
  expect(evalExpr("(a", get)).toBeNull();
});

test("calculated fields follow the filled ones, chains included, and only changes come back", () => {
  const fields: CalcField[] = [
    { name: "qty", value: "" },
    { name: "price", value: "" },
    { name: "line", value: "", calc: { expr: "qty * price" } },
    { name: "items.0", value: "5" },
    { name: "items.1", value: "7" },
    { name: "subtotal", value: "", calc: { op: "SUM", fields: ["line", "items"] } },
    { name: "total", value: "", calc: { expr: "subtotal * 1.15" }, format: { decimals: 2, sep: 0, currency: "", prepend: false } },
  ];
  const out = runCalcs(fields, { qty: "2", price: "٥٠" });
  expect(out).toEqual({ line: "100", subtotal: "112", total: "128.80" });
  // Nothing changes when the stored results are already right.
  const stored = fields.map((f) => (f.name in out ? { ...f, value: out[f.name] } : f));
  expect(runCalcs(stored, { qty: "2", price: "٥٠" })).toEqual({});
  expect(runCalcs([{ name: "a", value: "1" }], {})).toEqual({});
});
