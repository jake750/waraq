// @vitest-environment happy-dom
import { fromXfdf, toXfdf } from "../../src/editor/xfdf";
import type { Field } from "../../src/editor/forms";

const rect = { x: 0, y: 0, w: 10, h: 10 };
const fields: Field[] = [
  { name: "person.name", kind: "text", value: "", page: 0, rect, readOnly: false },
  { name: "person.city", kind: "dropdown", value: "", options: ["Riyadh", "Jeddah"], page: 0, rect, readOnly: false },
  { name: "agree", kind: "check", value: false, page: 0, rect, readOnly: false },
  { name: "langs", kind: "list", value: [], options: ["ar", "en", "fr"], page: 0, rect, readOnly: false },
  { name: "id", kind: "text", value: "A1", page: 0, rect, readOnly: true },
];

test("answers go out as nested XFDF and come back the same", () => {
  const values = { "person.name": "علي <ع&م>", "person.city": "Jeddah", agree: true, langs: ["ar", "en"] };
  const xml = toXfdf(fields, values, "form.pdf");
  expect(xml).toContain('<field name="person">');
  expect(xml).toContain("علي &lt;ع&amp;م&gt;");
  expect(fromXfdf(xml, fields)).toEqual(values);
});

test("flat names from other apps are read; unknown fields, bad options and read-only ones are skipped", () => {
  const xml = `<?xml version="1.0"?><xfdf xmlns="http://ns.adobe.com/xfdf/"><fields>
    <field name="person.name"><value>Sara</value></field>
    <field name="person.city"><value>Paris</value></field>
    <field name="agree"><value>Off</value></field>
    <field name="id"><value>X</value></field>
    <field name="other"><value>?</value></field></fields></xfdf>`;
  expect(fromXfdf(xml, fields)).toEqual({ "person.name": "Sara", agree: false });
  expect(fromXfdf("<html/>", fields)).toBeNull();
});
