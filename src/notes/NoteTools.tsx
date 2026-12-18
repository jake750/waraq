import { useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, CaseSensitive, Code, Eraser, Heading1, Heading2, Heading3, ImagePlus, IndentDecrease, IndentIncrease, Italic, Link2, List, ListChecks, ListOrdered, Mic,
  Minus, Paperclip, PenLine, Pilcrow, PilcrowLeft, PilcrowRight, Plus, Quote, Redo2, SquareCode, Strikethrough, Table, Underline, Undo2, X, type LucideIcon,
} from "lucide-react";
import { useT } from "../i18n";
import MoreMenu, { type MoreItem } from "../reader/MoreMenu";
import { ICON } from "../shell/icons";
import { onRovingKey } from "../ui/roving";
import { keepFocus, linkAsk } from "../write/parts";
import { useW } from "../write/strings";
import type { Ask } from "../write/WSheet";

export const TEXT_COLORS = ["#d93025", "#c26401", "#188038", "#1a73e8", "#9334e6", "#5f6368"];
export const MARK_COLORS = ["#fff2a8", "#ffd6d1", "#cdeecf", "#cfe3ff", "#e6d5fb"];

export type InsertActions = { picture(): void; camera(): void; scan(): void; draw(): void; voice(): void; file(): void };

/** The bar above the keyboard: to-dos, the "Aa" panel, pictures, drawing, voice. */
export default function NoteTools({ editor, insert, onAsk, locale }: { editor: Editor; insert: InsertActions; onAsk(a: Ask): void; locale: string }) {
  const t = useT();
  const w = useW();
  const [panel, setPanel] = useState(false);
  const [menu, setMenu] = useState(false);
  const c = () => editor.chain().focus();
  const btn = (label: string, Icon: LucideIcon, run: () => void, on?: boolean, off?: boolean, flip?: boolean): ReactNode => (
    <button key={label} type="button" className="w-tool" aria-pressed={on} disabled={off} onClick={run} aria-label={label} title={label}>
      <Icon size={ICON.md} className={flip ? "flip-rtl" : undefined} />
    </button>
  );
  const dots = (label: string, colors: string[], now: unknown, set: (v: string | null) => void) => (
    <div className="nt-row" role="group" aria-label={label} onKeyDown={onRovingKey}>
      <button type="button" className="w-dot w-dot-none" aria-pressed={!now} onClick={() => set(null)} aria-label={`${label}: ${w.none}`} title={w.none} />
      {colors.map((v) => (
        <button key={v} type="button" className="w-dot" style={{ background: v }} aria-pressed={now === v} onClick={() => set(v)} aria-label={`${label}: ${w.colorNames[v] ?? v}`} title={w.colorNames[v]} />
      ))}
    </div>
  );
  const stamp = () => c().insertContent(new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" }).format(Date.now())).run();
  const items: MoreItem[] = [
    { label: w.camera, icon: ImagePlus, run: insert.camera, group: 0 },
    { label: w.scanPaper, icon: SquareCode, run: insert.scan, group: 0 },
    { label: w.attach, icon: Paperclip, run: insert.file, group: 0 },
    { label: w.link, icon: Link2, run: () => onAsk(linkAsk(editor, w)), group: 1 },
    { label: w.table, icon: Table, run: () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), group: 1 },
    { label: w.dateTime, icon: Plus, run: stamp, group: 1 },
    { label: w.hr, icon: Minus, run: () => c().setHorizontalRule().run(), group: 1 },
    { label: w.codeBlock, icon: SquareCode, run: () => c().toggleCodeBlock().run(), group: 1 },
  ];
  const inTable = editor.isActive("table");
  const align = (v: string) => editor.isActive({ textAlign: v });
  return (
    <div className="nt-bottom" {...keepFocus}>
      {panel && (
        <div className="nt-panel" role="group" aria-label={w.formatting}>
          <div className="nt-row" onKeyDown={onRovingKey}>
            {btn(w.h1, Heading1, () => c().toggleHeading({ level: 1 }).run(), editor.isActive("heading", { level: 1 }))}
            {btn(w.h2, Heading2, () => c().toggleHeading({ level: 2 }).run(), editor.isActive("heading", { level: 2 }))}
            {btn(w.h3, Heading3, () => c().toggleHeading({ level: 3 }).run(), editor.isActive("heading", { level: 3 }))}
            {btn(w.body, Pilcrow, () => c().setParagraph().run(), editor.isActive("paragraph"))}
            <i className="w-sep" />
            {(
              [
                ["0.85em", w.sizeSmall],
                [null, w.sizeNormal],
                ["1.25em", w.sizeLarge],
              ] as const
            ).map(([v, label]) => (
              <button key={label} type="button" className="w-tool w-tool-text" aria-pressed={(editor.getAttributes("textStyle").fontSize ?? null) === v} onClick={() => (v ? c().setFontSize(v).run() : c().unsetFontSize().run())}>
                {label}
              </button>
            ))}
          </div>
          <div className="nt-row" onKeyDown={onRovingKey}>
            {btn(w.bold, Bold, () => c().toggleBold().run(), editor.isActive("bold"))}
            {btn(w.italic, Italic, () => c().toggleItalic().run(), editor.isActive("italic"))}
            {btn(w.underline, Underline, () => c().toggleUnderline().run(), editor.isActive("underline"))}
            {btn(w.strike, Strikethrough, () => c().toggleStrike().run(), editor.isActive("strike"))}
            {btn(w.code, Code, () => c().toggleCode().run(), editor.isActive("code"))}
            {btn(w.clear, Eraser, () => c().unsetAllMarks().clearNodes().run())}
            <i className="w-sep" />
            {btn(w.bullets, List, () => c().toggleBulletList().run(), editor.isActive("bulletList"))}
            {btn(w.numbers, ListOrdered, () => c().toggleOrderedList().run(), editor.isActive("orderedList"))}
            {btn(w.quote, Quote, () => c().toggleBlockquote().run(), editor.isActive("blockquote"))}
          </div>
          <div className="nt-row" onKeyDown={onRovingKey}>
            {btn(w.alignRight, AlignRight, () => c().setTextAlign("right").run(), align("right"))}
            {btn(w.alignCenter, AlignCenter, () => c().setTextAlign("center").run(), align("center"))}
            {btn(w.alignLeft, AlignLeft, () => c().setTextAlign("left").run(), align("left"))}
            <i className="w-sep" />
            {btn(w.outdent, IndentDecrease, () => (c().liftListItem("taskItem").run() || c().liftListItem("listItem").run() ? 0 : c().indentBlock(-1).run()), undefined, undefined, true)}
            {btn(w.indent, IndentIncrease, () => (c().sinkListItem("taskItem").run() || c().sinkListItem("listItem").run() ? 0 : c().indentBlock(1).run()), undefined, undefined, true)}
            <i className="w-sep" />
            {btn(w.dirRtl, PilcrowLeft, () => c().setTextDirection("rtl").run())}
            {btn(w.dirLtr, PilcrowRight, () => c().setTextDirection("ltr").run())}
          </div>
          {dots(w.textColor, TEXT_COLORS, editor.getAttributes("textStyle").color, (v) => (v ? c().setColor(v).run() : c().unsetColor().run()))}
          {dots(w.highlight, MARK_COLORS, editor.getAttributes("highlight").color, (v) => (v ? c().setHighlight({ color: v }).run() : c().unsetHighlight().run()))}
        </div>
      )}
      {inTable && (
        <div className="w-tools" role="toolbar" aria-label={w.table}>
          {(
            [
              [w.rowAfter, () => c().addRowAfter().run()],
              [w.colAfter, () => c().addColumnAfter().run()],
              [w.rowDelete, () => c().deleteRow().run()],
              [w.colDelete, () => c().deleteColumn().run()],
              [w.tableDelete, () => c().deleteTable().run()],
            ] as [string, () => void][]
          ).map(([label, run]) => (
            <button key={label} type="button" className="w-tool w-tool-text" onClick={run}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="w-tools nt-main" role="toolbar" aria-label={w.tools} onKeyDown={onRovingKey}>
        {btn(w.todo, ListChecks, () => c().toggleTaskList().run(), editor.isActive("taskList"))}
        <button type="button" className="w-tool" aria-pressed={panel} aria-expanded={panel} onClick={() => setPanel(!panel)} aria-label={w.formatting} title={w.formatting}>
          {panel ? <X size={ICON.md} /> : <CaseSensitive size={ICON.lg} />}
        </button>
        {btn(w.picture, ImagePlus, insert.picture)}
        {btn(w.draw, PenLine, insert.draw)}
        {btn(w.voice, Mic, insert.voice)}
        <i className="w-sep" />
        {btn(t.edUndo, Undo2, () => c().undo().run(), undefined, !editor.can().undo(), true)}
        {btn(t.edRedo, Redo2, () => c().redo().run(), undefined, !editor.can().redo(), true)}
        <div className="tone-wrap nt-plus">
          <button type="button" className="w-tool" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)} aria-label={w.insert} title={w.insert}>
            <Plus size={ICON.md} />
          </button>
          {menu && <MoreMenu items={items} label={w.insert} onClose={() => setMenu(false)} />}
        </div>
      </div>
    </div>
  );
}
