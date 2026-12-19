// Ready-made documents, in both languages.

import type { Lang } from "../i18n";
import { DEFAULT_SETUP, type PageSetup } from "../write/export";

export type DocTemplateId = "resume" | "letter" | "report" | "minutes" | "proposal" | "article" | "invoice" | "paper";
export const DOC_TEMPLATES: DocTemplateId[] = ["resume", "letter", "report", "minutes", "proposal", "article", "invoice", "paper"];

const title = (s: string) => `<p data-role="title">${s}</p>`;
const sub = (s: string) => `<p data-role="subtitle">${s}</p>`;
const h = (s: string) => `<h1>${s}</h1>`;
const h2 = (s: string) => `<h2>${s}</h2>`;
const p = (s = "") => `<p>${s}</p>`;
const ul = (...i: string[]) => `<ul>${i.map((x) => `<li><p>${x}</p></li>`).join("")}</ul>`;
const todo = (...i: string[]) => `<ul data-type="taskList">${i.map((x) => `<li data-type="taskItem" data-checked="false"><p>${x}</p></li>`).join("")}</ul>`;
const table = (head: string[], ...rows: string[][]) => `<table><tbody><tr>${head.map((c) => `<th><p>${c}</p></th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td><p>${c}</p></td>`).join("")}</tr>`).join("")}</tbody></table>`;

const AR: Record<DocTemplateId, string> = {
  resume: title("اسمك الكامل") + sub("المسمّى الوظيفي · المدينة · رقم الهاتف · البريد") + h("نبذة") + p("جملتان عن خبرتك وما تجيده.") + h("الخبرة") + h2("المسمّى، جهة العمل") + p("من شهر/سنة إلى الآن") + ul("إنجاز بالأرقام", "مسؤولية رئيسية") + h("التعليم") + p("الشهادة، الجامعة، سنة التخرج") + h("المهارات") + ul("مهارة", "مهارة", "مهارة") + h("اللغات") + p("العربية: اللغة الأم · الإنجليزية: "),
  letter: p("{date}") + p() + p("السيد/ة: ") + p("الجهة: ") + p() + p("<strong>الموضوع: </strong>") + p() + p("السلام عليكم ورحمة الله وبركاته، وبعد:") + p() + p("اكتب طلبك هنا في فقرة قصيرة واضحة.") + p() + p("وتفضلوا بقبول فائق الاحترام والتقدير.") + p() + p("الاسم: ") + p("التوقيع: "),
  report: title("عنوان التقرير") + sub("إعداد: الاسم · {date}") + h("ملخص") + p("أهم ما توصّل إليه التقرير في فقرة واحدة.") + h("مقدمة") + p() + h("المنهجية") + p() + h("النتائج") + table(["البند", "القيمة", "ملاحظات"], ["", "", ""], ["", "", ""]) + h("التوصيات") + ul("", ""),
  minutes: title("محضر اجتماع") + sub("{date}") + p("<strong>المكان: </strong>") + p("<strong>الحاضرون: </strong>") + h("جدول الأعمال") + ul("", "") + h("ما نوقش") + p() + h("القرارات") + ul("") + h("المهام") + table(["المهمة", "المسؤول", "الموعد"], ["", "", ""], ["", "", ""]),
  proposal: title("اسم المشروع") + sub("عرض مقدّم إلى: الجهة") + h("المشكلة") + p() + h("الحل المقترح") + p() + h("نطاق العمل") + ul("", "") + h("الجدول الزمني") + table(["المرحلة", "المدة", "المخرجات"], ["", "", ""], ["", "", ""]) + h("التكلفة") + table(["البند", "السعر"], ["", ""], ["الإجمالي", ""]) + h("الخطوة التالية") + todo("اعتماد العرض", "توقيع العقد"),
  article: title("عنوان المقال") + sub("سطر يشدّ القارئ لما بعده") + p("ابدأ بالفكرة التي تريد أن تبقى مع القارئ.") + h2("الفكرة الأولى") + p() + h2("الفكرة الثانية") + p() + "<blockquote><p>اقتباس يلخّص المقال.</p></blockquote>" + h2("خاتمة") + p(),
  invoice: title("فاتورة") + sub("رقم: 001 · {date}") + p("<strong>من: </strong>") + p("<strong>إلى: </strong>") + p() + table(["الوصف", "الكمية", "السعر", "المجموع"], ["", "", "", ""], ["", "", "", ""], ["", "", "", ""], ["<strong>الإجمالي</strong>", "", "", ""]) + p() + p("<strong>طريقة الدفع: </strong>") + p("شكرًا لتعاملكم معنا."),
  paper: title("عنوان البحث") + sub("اسم الطالب · المشرف · الجامعة · السنة") + '<div data-page-break=""></div>' + '<div data-toc="" data-title="المحتويات"></div>' + '<div data-page-break=""></div>' + h("الملخص") + p() + h("المقدمة") + h2("مشكلة البحث") + p() + h2("أهداف البحث") + ul("", "") + h("الدراسات السابقة") + p() + h("المنهجية") + p() + h("النتائج والمناقشة") + p() + h("الخاتمة") + p() + h("المراجع") + "<ol><li><p></p></li></ol>",
};
const EN: Record<DocTemplateId, string> = {
  resume: title("Your full name") + sub("Job title · City · Phone · Email") + h("Profile") + p("Two sentences about your experience and what you do well.") + h("Experience") + h2("Job title, company") + p("Month year to now") + ul("A result, with numbers", "A main responsibility") + h("Education") + p("Degree, university, year") + h("Skills") + ul("Skill", "Skill", "Skill") + h("Languages") + p("English: native · Arabic: "),
  letter: p("{date}") + p() + p("To: ") + p("Organisation: ") + p() + p("<strong>Subject: </strong>") + p() + p("Dear Sir or Madam,") + p() + p("Write your request here in one short, clear paragraph.") + p() + p("Yours faithfully,") + p() + p("Name: ") + p("Signature: "),
  report: title("Report title") + sub("By: name · {date}") + h("Summary") + p("The main finding in one paragraph.") + h("Introduction") + p() + h("Method") + p() + h("Results") + table(["Item", "Value", "Notes"], ["", "", ""], ["", "", ""]) + h("Recommendations") + ul("", ""),
  minutes: title("Meeting minutes") + sub("{date}") + p("<strong>Place: </strong>") + p("<strong>Present: </strong>") + h("Agenda") + ul("", "") + h("Discussion") + p() + h("Decisions") + ul("") + h("Actions") + table(["Action", "Owner", "Due"], ["", "", ""], ["", "", ""]),
  proposal: title("Project name") + sub("Proposal for: organisation") + h("The problem") + p() + h("The solution") + p() + h("Scope") + ul("", "") + h("Timeline") + table(["Phase", "Length", "Deliverables"], ["", "", ""], ["", "", ""]) + h("Cost") + table(["Item", "Price"], ["", ""], ["Total", ""]) + h("Next step") + todo("Approve the proposal", "Sign the contract"),
  article: title("Article title") + sub("A line that makes the reader go on") + p("Start with the idea that should stay with the reader.") + h2("First idea") + p() + h2("Second idea") + p() + "<blockquote><p>A quote that sums it up.</p></blockquote>" + h2("Closing") + p(),
  invoice: title("Invoice") + sub("No. 001 · {date}") + p("<strong>From: </strong>") + p("<strong>To: </strong>") + p() + table(["Description", "Quantity", "Price", "Amount"], ["", "", "", ""], ["", "", "", ""], ["", "", "", ""], ["<strong>Total</strong>", "", "", ""]) + p() + p("<strong>Payment: </strong>") + p("Thank you for your business."),
  paper: title("Paper title") + sub("Student · Supervisor · University · Year") + '<div data-page-break=""></div>' + '<div data-toc="" data-title="Contents"></div>' + '<div data-page-break=""></div>' + h("Abstract") + p() + h("Introduction") + h2("Research problem") + p() + h2("Objectives") + ul("", "") + h("Literature review") + p() + h("Method") + p() + h("Results and discussion") + p() + h("Conclusion") + p() + h("References") + "<ol><li><p></p></li></ol>",
};

export function docTemplate(id: DocTemplateId, lang: Lang, locale: string, now = Date.now()): { html: string; setup: PageSetup } {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(now);
  const formal = id === "paper" || id === "report" || id === "proposal";
  return {
    html: (lang === "ar" ? AR : EN)[id].replace(/\{date\}/g, date),
    setup: { ...DEFAULT_SETUP, ...(id === "paper" ? { margins: [25, 25, 25, 25] as PageSetup["margins"], lineHeight: 1.8 } : {}), ...(formal ? { numbers: "center" as const, skipFirst: id === "paper" } : {}) },
  };
}

export type BuildingBlock = "meeting" | "email" | "tracker" | "roadmap" | "decisions" | "contacts";
export const BUILDING_BLOCKS: BuildingBlock[] = ["meeting", "email", "tracker", "roadmap", "decisions", "contacts"];
const blank = (s: string) => `<span data-blank-text="" data-blank="${s}">${s}</span>`;
const choice = (...o: string[]) => `<span data-options="${o.join("&#10;")}" data-value="${o[0]}">${o[0]}</span>`;

/** A ready part of a document, put in where the cursor is. */
export function buildingBlock(id: BuildingBlock, lang: Lang, locale: string, now = Date.now()): string {
  const ar = lang === "ar";
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(now);
  const day = `<span data-day="${new Date(now).toISOString().slice(0, 10)}" data-text="${date}">${date}</span>`;
  const state = ar ? choice("لم تبدأ", "قيد العمل", "متوقفة", "اكتملت") : choice("Not started", "In progress", "Blocked", "Done");
  const b = (x: string, y: string) => blank(ar ? x : y);
  const t = (x: string, y: string) => (ar ? x : y);
  const name = b("الاسم", "Name");
  const what = b("المهمة", "Task");
  const strong = (x: string, y: string, rest = "") => p(`<strong>${t(x, y)}</strong>${rest}`);
  const three = (row: string[]) => [row, row, row];
  switch (id) {
    case "meeting":
      return h2(t("ملاحظات الاجتماع", "Meeting notes")) + strong("التاريخ:", "Date:", ` ${day}`) + strong("الحاضرون:", "Attendees:", ` ${b("الأسماء", "Names")}`) + strong("الملاحظات", "Notes") + ul("") + strong("المهام", "Action items") + todo("", "");
    case "email":
      return table([t("إلى", "To"), b("العنوان", "Address")], [t("نسخة", "Cc"), b("العنوان", "Address")], [t("الموضوع", "Subject"), b("الموضوع", "Subject")]) + p();
    case "tracker":
      return table(ar ? ["المهمة", "المسؤول", "الموعد", "الحالة", "ملاحظات"] : ["Task", "Owner", "Due", "Status", "Notes"], ...three([what, name, day, state, ""]));
    case "roadmap":
      return table(ar ? ["المرحلة", "الحالة", "البداية", "النهاية"] : ["Phase", "Status", "Start", "End"], ...[t("التخطيط", "Planning"), t("التنفيذ", "Building"), t("الإطلاق", "Launch")].map((x) => [x, state, day, day]));
    case "decisions":
      return table(ar ? ["القرار", "السبب", "من قرّر", "التاريخ"] : ["Decision", "Reason", "Decided by", "Date"], ...three([b("القرار", "Decision"), "", name, day]).slice(1));
    case "contacts":
      return table(ar ? ["الاسم", "الدور", "الهاتف", "البريد"] : ["Name", "Role", "Phone", "Email"], ...three([name, "", "", ""]));
  }
}
