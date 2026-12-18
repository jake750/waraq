// The bar of a selected part that is not words: an attached file, a footnote, an equation, a
// bookmark or a status label. And the sheet an equation is written in.

import { useLayoutEffect, useRef, useState } from "react";
import { NodeSelection } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { Download, ExternalLink, Pencil, Trash2, type LucideIcon } from "lucide-react";
import { openOutput, revealOutput } from "../convert/native";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import { drawMath, shownName, STATUS_FILL, STATUSES } from "./blocks";
import { blobUrl, dataUrlBytes, pickBlobs } from "./media";
import { keepFocus, saveMedia, setPart, type Toast } from "./parts";
import { useW } from "./strings";
import WSheet, { type Ask } from "./WSheet";

const KINDS = ["attachment", "footnote", "equation", "bookmark", "status"] as const;
type Kind = (typeof KINDS)[number];

/** The part that is selected by itself, if one is. */
export function objectAt(editor: Editor): { kind: Kind; attrs: Record<string, unknown> } | null {
  const s = editor.state.selection;
  if (!(s instanceof NodeSelection)) return null;
  const kind = KINDS.find((k) => k === s.node.type.name);
  return kind ? { kind, attrs: s.node.attrs } : null;
}

/** Largest file kept inside a note: the note is read and saved whole. */
export const MAX_FILE = 15_000_000;
export async function attachFile(editor: Editor, onToast: Toast, w: ReturnType<typeof useW>): Promise<void> {
  for (const f of await pickBlobs("*/*", { multiple: true })) {
    if (f.size > MAX_FILE) {
      onToast(w.attachBig, undefined, "error");
      continue;
    }
    const src = await blobUrl(f);
    if (!editor.isDestroyed) editor.chain().focus().insertAttachment({ src, name: f.name, size: f.size }).run();
  }
}

export function ObjectBar({ editor, onAsk, onToast, onEquation }: { editor: Editor; onAsk(a: Ask): void; onToast: Toast; onEquation?(src: string): void }) {
  const t = useT();
  const w = useW();
  const at = objectAt(editor);
  if (!at) return null;
  const { kind, attrs } = at;
  const set = (a: Record<string, unknown>) => setPart(editor, kind, a);
  const btn = (label: string, Icon: LucideIcon, run: () => void) => (
    <button key={label} type="button" className="w-tool" onClick={run} aria-label={label} title={label}>
      <Icon size={ICON.md} />
    </button>
  );
  const ask = (title: string, label: string, key: string) => btn(w.edit, Pencil, () => onAsk({ title, label, value: String(attrs[key]), ok: w.save, run: (v) => set({ [key]: v }) }));
  const name = String(attrs.name ?? "");
  const save = () => saveFile(String(attrs.src), name);
  const failed = () => onToast(t.saveFailed, undefined, "error");
  return (
    <div className="w-tools w-pic" role="toolbar" aria-label={w[kind]} {...keepFocus}>
      {kind === "attachment" && (
        <>
          {btn(w.saveAsFile, Download, () => void save().then((s) => s && onToast(w.savedTo(s.label ?? s.name)), failed))}
          {/* A kind of file the app does not open itself (a program) is only shown in its folder. */}
          {btn(w.attachOpen, ExternalLink, () => void save().then((s) => s && openOutput(s, dataUrlBytes(String(attrs.src))?.mime ?? "*/*").catch(() => revealOutput(s)).then(() => onToast(w.savedTo(s.label ?? s.name)))).catch(failed))}
        </>
      )}
      {kind === "footnote" && ask(w.footnote, w.footnoteLabel, "text")}
      {kind === "bookmark" && ask(w.bookmark, w.bookmarkLabel, "name")}
      {kind === "equation" && onEquation && btn(w.edit, Pencil, () => onEquation(String(attrs.src)))}
      {kind === "status" &&
        STATUSES.map((s) => (
          <button key={s} type="button" className="w-tool w-tool-text" aria-pressed={attrs.kind === s} onClick={() => set({ kind: s, label: w.statuses[s] })}>
            <i className="w-status-dot" style={{ background: STATUS_FILL[s][0] }} />
            {w.statuses[s]}
          </button>
        ))}
      <span className="w-objname" dir="auto">
        {kind === "footnote" ? String(attrs.text) : kind === "attachment" || kind === "bookmark" ? shownName(name) : ""}
      </span>
      {btn(w.remove, Trash2, () => editor.commands.deleteSelection())}
    </div>
  );
}

/** Saves an attached file under its own name and kind. */
const saveFile = (src: string, name: string) => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? saveMedia(src, name.slice(0, dot), name.slice(dot + 1)) : saveMedia(src, name);
};

/** What each key of the sheet types, and where in it the cursor lands. */
const PARTS = [
  ["frac", "\\frac{}{}", 6], ["root", "\\sqrt{}", 6], ["pow", "^{}", 2], ["sub", "_{}", 2], ["sum", "\\sum_{i=1}^{n} ", 15], ["int", "\\int_{a}^{b} ", 13], ["lim", "\\lim_{x \\to 0} ", 15],
] as const;
const SIGNS = "± × ÷ ≤ ≥ ≠ ≈ ∞ → ∈ ∂ π α β γ θ λ μ σ φ ω Δ Ω".split(" ");

/** An equation being written, drawn as it changes. */
export function EquationSheet({ start, onClose, onDone }: { start: string | null; onClose(): void; onDone(src: string): void }) {
  const w = useW();
  return (
    <WSheet show={start !== null} title={w.equation} onClose={onClose}>
      {start !== null && <EquationForm start={start} onDone={onDone} />}
    </WSheet>
  );
}
function EquationForm({ start, onDone }: { start: string; onDone(src: string): void }) {
  const w = useW();
  const [src, setSrc] = useState(start);
  const box = useRef<HTMLTextAreaElement>(null);
  const shown = useRef<HTMLDivElement>(null);
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    drawMath(shown.current!, src);
    if (caret.current === null) return;
    box.current!.focus();
    box.current!.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [src]);
  const put = (s: string, at = s.length) => {
    const { selectionStart: a, selectionEnd: b } = box.current!;
    caret.current = a + at;
    setSrc(src.slice(0, a) + s + src.slice(b));
  };
  const key = (label: string, show: string, run: () => void) => (
    <button key={label} type="button" className="btn btn-sm btn-ghost" onMouseDown={(e) => e.preventDefault()} onClick={run} aria-label={label} title={label}>
      {show}
    </button>
  );
  return (
    <form className="w-form" onSubmit={(e) => (e.preventDefault(), src.trim() && onDone(src.trim()))}>
      <div className="w-mathview" ref={shown} aria-hidden />
      <label className="field">
        <span className="field-label">{w.equationLabel}</span>
        <textarea ref={box} className="text-input w-mathsrc" dir="ltr" rows={2} autoFocus spellCheck={false} autoCapitalize="off" autoComplete="off" value={src} placeholder="x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}" onChange={(e) => setSrc(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), src.trim() && onDone(src.trim()))} />
      </label>
      <div className="w-mathkeys">{PARTS.map(([id, s, at]) => key(w.mathParts[id], w.mathParts[id], () => put(s, at)))}</div>
      <div className="w-mathkeys" dir="ltr">
        {SIGNS.map((s) => key(s, s, () => put(s)))}
      </div>
      <p className="settings-hint">{w.equationHint}</p>
      <div className="w-actions">
        <button className="btn btn-primary" disabled={!src.trim()}>
          {start ? w.save : w.insert}
        </button>
      </div>
    </form>
  );
}
