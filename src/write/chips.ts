// Smart chips: a date that can be changed, a list to choose from, and a place waiting for words.

import { Extension, Node } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    waraqChips: {
      insertDate(day: string, text: string): ReturnType;
      insertChoice(options: string[]): ReturnType;
      insertBlank(text: string): ReturnType;
    };
  }
}
const data = (key: string) => ({ default: "", parseHTML: (el: HTMLElement) => el.getAttribute(`data-${key}`) ?? "", renderHTML: () => ({}) });
const chip = { group: "inline", inline: true, atom: true, selectable: true } as const;

/** A day, shown as the language writes it. */
export const DateChip = Node.create({
  name: "dateChip",
  ...chip,
  addAttributes: () => ({ day: data("day"), text: data("text") }),
  parseHTML: () => [{ tag: "span[data-day]", priority: 60 }],
  renderHTML: ({ node: { attrs: a } }) => ["span", { "data-day": a.day, "data-text": a.text, class: "rt-chip" }, a.text],
});
/** One of a few words, changed by pressing it. `options`: a line each. */
export const ChoiceChip = Node.create({
  name: "choice",
  ...chip,
  addAttributes: () => ({ options: data("options"), value: data("value") }),
  parseHTML: () => [{ tag: "span[data-options]", priority: 60 }],
  renderHTML: ({ node: { attrs: a } }) => ["span", { "data-options": a.options, "data-value": a.value, class: "rt-chip rt-choice" }, a.value],
});
/** "Name", "Address": pressed and typed over. */
export const BlankChip = Node.create({
  name: "blank",
  ...chip,
  addAttributes: () => ({ text: data("blank") }),
  parseHTML: () => [{ tag: "span[data-blank-text]", priority: 60 }],
  renderHTML: ({ node: { attrs: a } }) => ["span", { "data-blank-text": "", "data-blank": a.text, class: "rt-chip rt-blank" }, a.text],
});
export const ChipCommands = Extension.create({
  name: "chipCommands",
  addCommands: () => ({
    insertDate: (day, text) => ({ chain }) => chain().insertContent([{ type: "dateChip", attrs: { day, text } }, { type: "text", text: " " }]).run(),
    insertChoice: (options) => ({ chain }) => chain().insertContent([{ type: "choice", attrs: { options: options.join("\n"), value: options[0] } }, { type: "text", text: " " }]).run(),
    insertBlank: (text) => ({ chain }) => chain().insertContent({ type: "blank", attrs: { text } }).run(),
  }),
});
export const CHIPS = [DateChip, ChoiceChip, BlankChip, ChipCommands];
/** The words of a chip, for a plain text. */
export const chipText = (type: string | undefined, a: Record<string, unknown> | undefined): string | null => (type === "dateChip" || type === "blank" ? String(a?.text ?? "") : type === "choice" ? String(a?.value ?? "") : null);
