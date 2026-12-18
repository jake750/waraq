// Ready-made notes. Written as HTML for reading here; turned into the editor's own form when used.

import { generateJSON } from "@tiptap/react";
import type { Lang } from "../i18n";
import { richExtensions, type Rich } from "../write/engine";

export type TemplateId = "meeting" | "shopping" | "diary" | "week" | "lecture" | "recipe" | "travel" | "habits";
export const TEMPLATES: TemplateId[] = ["meeting", "shopping", "diary", "week", "lecture", "recipe", "travel", "habits"];

const todo = (...items: string[]) => `<ul data-type="taskList">${items.map((i) => `<li data-type="taskItem" data-checked="false"><p>${i}</p></li>`).join("")}</ul>`;
const list = (...items: string[]) => `<ul>${items.map((i) => `<li><p>${i}</p></li>`).join("")}</ul>`;
const h = (s: string) => `<h2>${s}</h2>`;
const grid = (head: string[], rows: string[], cols = head.length) =>
  `<table><tbody><tr>${head.map((c) => `<th><p>${c}</p></th>`).join("")}</tr>${rows.map((r) => `<tr><td><p>${r}</p></td>${"<td><p></p></td>".repeat(cols - 1)}</tr>`).join("")}</tbody></table>`;

const HTML: Record<Lang, Record<TemplateId, string>> = {
  ar: {
    meeting: `<p><strong>التاريخ:</strong> {date}</p><p><strong>الحاضرون:</strong> </p>${h("جدول الأعمال")}${list("", "")}${h("ما نوقش")}<p></p>${h("القرارات")}${list("")}${h("المهام بعد الاجتماع")}${todo("", "")}`,
    shopping: `${h("خضار وفواكه")}${todo("", "")}${h("ألبان ومخبوزات")}${todo("", "")}${h("للبيت")}${todo("")}`,
    diary: `<p><strong>{date}</strong></p>${h("كيف كان يومي")}<p></p>${h("ثلاثة أشياء أنا ممتن لها")}<ol><li><p></p></li><li><p></p></li><li><p></p></li></ol>${h("غدًا")}${todo("")}`,
    week: `${h("هدف الأسبوع")}<p></p>${["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"].map((d) => `<h3>${d}</h3>${todo("")}`).join("")}`,
    lecture: `<p><strong>المادة:</strong> </p><p><strong>التاريخ:</strong> {date}</p>${h("أهم الأفكار")}${list("", "")}${h("تعريفات")}<p></p>${h("أسئلة للمراجعة")}${todo("", "")}`,
    recipe: `<p><strong>تكفي:</strong>  · <strong>الوقت:</strong> </p>${h("المقادير")}${todo("", "", "")}${h("الطريقة")}<ol><li><p></p></li><li><p></p></li></ol>${h("ملاحظات")}<p></p>`,
    travel: `<p><strong>الوجهة:</strong>  · <strong>التاريخ:</strong> </p>${h("وثائق")}${todo("جواز السفر", "التذاكر", "حجز الفندق")}${h("ملابس")}${todo("", "")}${h("أجهزة")}${todo("الشاحن", "سماعات", "بطارية متنقلة")}${h("قبل الخروج")}${todo("إغلاق الغاز والماء", "إغلاق النوافذ")}`,
    habits: `${h("أسبوع {date}")}${grid(["العادة", "ح", "ن", "ث", "ر", "خ", "ج", "س"], ["شرب الماء", "رياضة", "قراءة", ""])}${h("ملاحظات")}<p></p>`,
  },
  en: {
    meeting: `<p><strong>Date:</strong> {date}</p><p><strong>Present:</strong> </p>${h("Agenda")}${list("", "")}${h("Discussion")}<p></p>${h("Decisions")}${list("")}${h("Next steps")}${todo("", "")}`,
    shopping: `${h("Fruit and vegetables")}${todo("", "")}${h("Dairy and bakery")}${todo("", "")}${h("For the house")}${todo("")}`,
    diary: `<p><strong>{date}</strong></p>${h("How my day went")}<p></p>${h("Three things I’m grateful for")}<ol><li><p></p></li><li><p></p></li><li><p></p></li></ol>${h("Tomorrow")}${todo("")}`,
    week: `${h("Goal of the week")}<p></p>${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => `<h3>${d}</h3>${todo("")}`).join("")}`,
    lecture: `<p><strong>Course:</strong> </p><p><strong>Date:</strong> {date}</p>${h("Main ideas")}${list("", "")}${h("Definitions")}<p></p>${h("Questions to review")}${todo("", "")}`,
    recipe: `<p><strong>Serves:</strong>  · <strong>Time:</strong> </p>${h("Ingredients")}${todo("", "", "")}${h("Method")}<ol><li><p></p></li><li><p></p></li></ol>${h("Notes")}<p></p>`,
    travel: `<p><strong>Where:</strong>  · <strong>When:</strong> </p>${h("Documents")}${todo("Passport", "Tickets", "Hotel booking")}${h("Clothes")}${todo("", "")}${h("Devices")}${todo("Charger", "Headphones", "Power bank")}${h("Before leaving")}${todo("Turn off gas and water", "Close the windows")}`,
    habits: `${h("Week of {date}")}${grid(["Habit", "M", "T", "W", "T", "F", "S", "S"], ["Drink water", "Exercise", "Read", ""])}${h("Notes")}<p></p>`,
  },
};

export function templateDoc(id: TemplateId, lang: Lang, locale: string, now = Date.now()): Rich {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(now);
  return generateJSON(HTML[lang][id].replace(/\{date\}/g, date), richExtensions());
}

/** Any clean HTML (an imported file) as the editor's own form. */
export const richFromHtml = (html: string): Rich => generateJSON(html, richExtensions());
