import { fieldKey, quickFill, remember, suggestionsFor } from "../../src/editor/formMemory";
import type { Field } from "../../src/editor/forms";

const field = (name: string, extra: Partial<Field> = {}): Field => ({ name, kind: "text", value: "", page: 0, rect: { x: 0, y: 0, w: 1, h: 1 }, readOnly: false, ...extra });

test("the same question in different forms shares answers", () => {
  expect(fieldKey("form1.page1.Full_Name[0]")).toBe("fullname");
  expect(fieldKey("Full Name")).toBe("fullname");
  expect(fieldKey("الاسمُ الكامل")).toBe("الاسمالكامل");
  expect(fieldKey("123")).toBe("");
});

test("answers are remembered newest first and fill empty fields", () => {
  const fields = [field("Name"), field("City"), field("Notes", { readOnly: true }), field("Agree", { kind: "check" })];
  let mem = remember({}, fields, { Name: "Mona", City: " Oran ", Notes: "x", Agree: true });
  mem = remember(mem, fields, { Name: "Sara" });
  mem = remember(mem, fields, { Name: "Mona" });
  expect(mem).toEqual({ city: ["Oran"], name: ["Mona", "Sara"] });
  expect(suggestionsFor(mem, "full.name")).toEqual(["Mona", "Sara"]);
  const other = [field("name[0]"), field("city", { value: "Algiers" }), field("Zip", { maxLength: 3 })];
  expect(quickFill({ ...mem, zip: ["31000"] }, other, {})).toEqual({ "name[0]": "Mona", Zip: "310" });
  // A field the user already filled is left alone.
  expect(quickFill(mem, other, { "name[0]": "Lina" })).toEqual({});
});
