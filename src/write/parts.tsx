// Small pieces both editors use: the find bar, the bar of a selected picture, the saving sheet.

import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Editor } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, Captions, ChevronDown, ChevronUp, Crop, Download, ExternalLink, FileText, FolderOpen, Image as ImageIcon, MessageSquareText, PanelLeft, PanelRight, Pencil, ScanText, Share2, Trash2, X } from "lucide-react";
import { saveOutput, openOutput, revealOutput, shareOutput } from "../convert/native";
import { asConvertError } from "../convert/errors";
import type { Saved } from "../convert/queue";
import { useT } from "../i18n";
import { isAndroid } from "../platform";
import { loadSaveFolder } from "../prefs";
import { ICON } from "../shell/icons";
import { openLink } from "../reader/links";
import { reducedMotion } from "../ui/motion";
import { findState, replaceAll, replaceOne, setFind, showHit, stepFind } from "./find";
import { dataUrlBytes, extOf } from "./media";
import { readInk, type Drawing } from "./ink";
import { useD } from "../docs/words";
import { useW } from "./strings";
import WSheet, { type Ask } from "./WSheet";
import { OUT_FMTS, OUT_MIME, type OutComment, type OutFmt, type PageSetup } from "./export";

/** Keeps the cursor (and the phone's keyboard) where it is when a toolbar button is pressed. */
// A field or a list inside the bar still takes the press: without it, it would neither open nor be typed in.
const isField = (e: React.SyntheticEvent) => !!(e.target as HTMLElement).closest("input, select, textarea, label");
export const keepFocus = { onPointerDown: (e: React.PointerEvent) => e.pointerType === "mouse" && !isField(e) && e.preventDefault(), onMouseDown: (e: React.MouseEvent) => !isField(e) && e.preventDefault() };

export type Toast = (msg: string | null, undo?: () => void, kind?: "info" | "success" | "error", label?: string) => void;

export function FindBar({ editor, start = "", replace: withReplace, onClose, onToast }: { editor: Editor; start?: string; replace?: boolean; onClose(): void; onToast: Toast }) {
  const t = useT();
  const w = useW();
  const [q, setQ] = useState(start);
  const [exact, setExact] = useState(false);
  const [to, setTo] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const f = findState(editor);
  useEffect(() => {
    setFind(editor, { query: q, exact, at: 0 });
    showHit(editor);
  }, [editor, q, exact]);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
    return () => {
      if (!editor.isDestroyed) setFind(editor, { query: "" });
    };
  }, [editor]);
  return (
    <div className="w-find" role="search" onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onClose())}>
      <div className="w-find-row">
        <input
          ref={input}
          className="text-input"
          dir={q ? "auto" : undefined}
          value={q}
          placeholder={t.edFindWhat}
          aria-label={t.edFindWhat}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            stepFind(editor, e.shiftKey ? -1 : 1);
          }}
        />
        <span className="w-find-count" role="status" dir="ltr">
          {q ? `${f.hits.length ? f.at + 1 : 0} / ${f.hits.length}` : ""}
        </span>
        <button type="button" className="icon-btn" onClick={() => stepFind(editor, -1)} disabled={!f.hits.length} aria-label={w.findPrev} title={w.findPrev}>
          <ChevronUp size={ICON.md} />
        </button>
        <button type="button" className="icon-btn" onClick={() => stepFind(editor, 1)} disabled={!f.hits.length} aria-label={w.findNext} title={w.findNext}>
          <ChevronDown size={ICON.md} />
        </button>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close} title={t.close}>
          <X size={ICON.md} />
        </button>
      </div>
      {withReplace && editor.isEditable && (
        <div className="w-find-row">
          <input className="text-input" dir={to ? "auto" : undefined} value={to} placeholder={t.edReplaceWith} aria-label={t.edReplaceWith} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), replaceOne(editor, to))} />
          <button type="button" className="btn btn-sm btn-ghost" disabled={!f.hits.length} onClick={() => replaceOne(editor, to)}>
            {w.replaceOne}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={!f.hits.length} onClick={() => onToast(t.edReplaced(replaceAll(editor, to)))}>
            {t.edReplaceAll}
          </button>
          <label className="check">
            <input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} />
            {w.matchCase}
          </label>
        </div>
      )}
    </div>
  );
}

/** Changes the selected part and keeps it selected, so its bar stays for the next change. */
export const setPart = (editor: Editor, type: string, attrs: Record<string, unknown>): boolean => {
  const at = editor.state.selection.from;
  return editor.chain().updateAttributes(type, attrs).setNodeSelection(at).run();
};

/** The picture that is selected, if one is. */
export const pictureAt = (editor: Editor): Record<string, unknown> | null => (editor.isActive("image") ? editor.getAttributes("image") : null);

/** Text read from a picture on this device. */
export async function pictureText(src: string): Promise<string> {
  const { reader, prepareForOcr } = await import("../ocr/ocr");
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(3, Math.max(1, 1600 / img.naturalWidth));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  const px = g.getImageData(0, 0, c.width, c.height);
  prepareForOcr(px.data, c.width, c.height);
  g.putImageData(px, 0, 0);
  const r = await reader();
  try {
    return (await r.read(c)).map((l) => l.text.trim()).filter(Boolean).join("\n");
  } finally {
    await r.stop();
  }
}

/** Saves a picture or recording kept in the text as a file of its own. */
export async function saveMedia(src: string, name: string, ext?: string): Promise<Saved | null> {
  const d = dataUrlBytes(src);
  return d && saveOutput(d.bytes, `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "file"}.${ext ?? extOf(d.mime)}`, loadSaveFolder() ?? "", d.mime);
}

export function PictureBar({ editor, onAsk, onEditInk, onToast, onOptions }: { editor: Editor; onOptions?(): void; onAsk(a: Ask): void; onEditInk(d: Drawing): void; onToast: Toast }) {
  const t = useT();
  const w = useW();
  const d = useD();
  const [busy, setBusy] = useState(false);
  const a = pictureAt(editor);
  if (!a) return null;
  const set = (attrs: Record<string, unknown>) => setPart(editor, "image", attrs);
  const ink = readInk(a.ink as string | null);
  const src = String(a.src);
  // The line under the picture: the one it has, or a new one.
  const caption = () => {
    const at = editor.state.selection.to;
    const next = editor.state.doc.nodeAt(at);
    if (next?.attrs.role === "caption") return void editor.chain().focus().setTextSelection({ from: at + 1, to: at + next.nodeSize - 1 }).run();
    const text = w.captionText;
    const attrs = { role: "caption", textAlign: (a.pct ?? 100) === 100 || a.place === "center" ? "center" : null };
    editor.chain().insertContentAt(at, { type: "paragraph", attrs, content: [{ type: "text", text }] }).setTextSelection({ from: at + 1, to: at + 1 + text.length }).focus().run();
  };
  return (
    <div className="w-tools w-pic" role="toolbar" aria-label={w.picture} {...keepFocus}>
      {[25, 50, 75, 100].map((p) => (
        <button key={p} type="button" className="w-tool w-tool-text" aria-pressed={(a.pct ?? 100) === p} onClick={() => set({ pct: p })} aria-label={w.picWidth(p)} title={w.picWidth(p)}>
          {p}%
        </button>
      ))}
      <i className="w-sep" />
      {(
        [
          ["start", w.placeStart, AlignLeft],
          ["center", w.alignCenter, AlignCenter],
          ["end", w.placeEnd, AlignRight],
        ] as const
      ).map(([place, label, Icon]) => (
        <button key={place} type="button" className="w-tool" aria-pressed={(a.place ?? "start") === place} onClick={() => set({ place })} aria-label={label} title={label}>
          <Icon size={ICON.md} className="flip-rtl" />
        </button>
      ))}
      {onOptions &&
        (
          [
            ["wrapLeft", d.wrapLeft, PanelLeft],
            ["wrapRight", d.wrapRight, PanelRight],
          ] as const
        ).map(([place, label, Icon]) => (
          <button key={place} type="button" className="w-tool" aria-pressed={a.place === place} onClick={() => set({ place, ...((a.pct ?? 100) === 100 ? { pct: 50 } : {}) })} aria-label={label} title={label}>
            <Icon size={ICON.md} />
          </button>
        ))}
      <i className="w-sep" />
      {onOptions && (
        <button type="button" className="w-tool" onClick={onOptions} aria-label={d.picOptions} title={d.picOptions}>
          <Crop size={ICON.md} />
        </button>
      )}
      {ink && (
        <button type="button" className="w-tool" onClick={() => onEditInk(ink)} aria-label={w.editDrawing} title={w.editDrawing}>
          <Pencil size={ICON.md} />
        </button>
      )}
      <button type="button" className="w-tool" onClick={caption} aria-label={w.captionAdd} title={w.captionAdd}>
        <Captions size={ICON.md} />
      </button>
      <button
        type="button"
        className="w-tool"
        onClick={() => onAsk({ title: w.altTitle, label: w.altLabel, hint: w.altHint, value: String(a.alt ?? ""), ok: w.save, empty: true, run: (alt) => set({ alt: alt || null }) })}
        aria-label={w.altTitle}
        title={w.altTitle}
        data-missing={a.alt ? undefined : ""}
      >
        <MessageSquareText size={ICON.md} />
      </button>
      <button
        type="button"
        className="w-tool"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          onToast(w.ocrBusy);
          const at = editor.state.selection.to;
          pictureText(src)
            .then(
              (text) => {
                if (!text) return onToast(w.ocrNone);
                onToast(w.ocrDone);
                if (!editor.isDestroyed) editor.commands.insertContentAt(Math.min(at, editor.state.doc.content.size), text.split("\n").map((l) => ({ type: "paragraph", content: [{ type: "text", text: l }] })));
              },
              () => onToast(w.ocrFailed, undefined, "error"),
            )
            .finally(() => setBusy(false));
        }}
        aria-label={w.ocr}
        title={w.ocr}
      >
        <ScanText size={ICON.md} />
      </button>
      <button type="button" className="w-tool" onClick={() => saveMedia(src, String(a.alt || w.picture)).then((s) => s && onToast(w.savedTo(s.label ?? s.name)), () => onToast(t.saveFailed, undefined, "error"))} aria-label={w.saveAsFile} title={w.saveAsFile}>
        <Download size={ICON.md} />
      </button>
      <button type="button" className="w-tool" onClick={() => editor.commands.deleteSelection()} aria-label={w.remove} title={w.remove}>
        <Trash2 size={ICON.md} />
      </button>
    </div>
  );
}

/** The recording that is selected, if one is. */
export const audioAt = (editor: Editor): Record<string, unknown> | null => (editor.isActive("audio") ? editor.getAttributes("audio") : null);

/** What can be done with a selected recording: name it, save it as a file, remove it. */
export function AudioBar({ editor, onAsk, onToast }: { editor: Editor; onAsk(a: Ask): void; onToast: Toast }) {
  const t = useT();
  const w = useW();
  const a = audioAt(editor);
  if (!a) return null;
  const name = String(a.name || w.voice);
  const save = () => saveMedia(String(a.src), name).then((s) => s && onToast(w.savedTo(s.label ?? s.name)), () => onToast(t.saveFailed, undefined, "error"));
  return (
    <div className="w-tools w-pic" role="toolbar" aria-label={w.voice} {...keepFocus}>
      <button type="button" className="w-tool" onClick={() => onAsk({ title: w.recName, label: w.name, value: name, ok: w.save, run: (v) => setPart(editor, "audio", { name: v }) })} aria-label={w.recName} title={w.recName}>
        <Pencil size={ICON.md} />
      </button>
      <button type="button" className="w-tool" onClick={() => void save()} aria-label={w.saveAsFile} title={w.saveAsFile}>
        <Download size={ICON.md} />
      </button>
      <button type="button" className="w-tool" onClick={() => editor.commands.deleteSelection()} aria-label={w.remove} title={w.remove}>
        <Trash2 size={ICON.md} />
      </button>
    </div>
  );
}

export const linkAsk = (editor: Editor, w: ReturnType<typeof useW>): Ask => {
  const old = editor.getAttributes("link").href as string | undefined;
  return {
    title: w.link,
    label: w.linkLabel,
    type: "url",
    value: old ?? "",
    ok: old ? w.save : w.insert,
    run: (v) => {
      const href = /^([a-z][a-z0-9+.-]*:|#|\/)/i.test(v) ? v : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `mailto:${v}` : `https://${v}`;
      const c = editor.chain().focus().extendMarkRange("link");
      if (editor.state.selection.empty && !old) c.insertContent({ type: "text", text: v, marks: [{ type: "link", attrs: { href } }] }).run();
      else c.setLink({ href }).run();
    },
    extra: old ? { label: w.linkRemove, run: () => editor.chain().focus().extendMarkRange("link").unsetLink().run() } : undefined,
  };
};

/** The link the cursor is in: where it goes, and open, change or remove it. */
export function LinkBar({ editor, onAsk }: { editor: Editor; onAsk(a: Ask): void }) {
  const w = useW();
  const href = editor.isActive("link") ? (editor.getAttributes("link").href as string | undefined) : undefined;
  if (!href || !editor.state.selection.empty) return null;
  return (
    <div className="w-linkbar" {...keepFocus}>
      <span dir="ltr">{href}</span>
      <button
        type="button"
        className="icon-btn"
        onClick={() => {
          const id = href.startsWith("#") ? decodeURIComponent(href.slice(1)) : null;
          if (id === null) return void openLink(href).catch(() => {});
          const head = [...editor.view.dom.querySelectorAll("[data-bookmark]")].find((b) => b.getAttribute("data-bookmark") === id) ?? [...editor.view.dom.querySelectorAll("h1,h2,h3,h4,h5,h6")].find((h) => h.textContent?.trim() === id);
          head?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
        }}
        aria-label={w.linkOpen}
        title={w.linkOpen}
      >
        <ExternalLink size={ICON.sm} />
      </button>
      <button type="button" className="icon-btn" onClick={() => onAsk(linkAsk(editor, w))} aria-label={w.linkEdit} title={w.linkEdit}>
        <Pencil size={ICON.sm} />
      </button>
    </div>
  );
}

const FMT_ICON = (f: OutFmt) => (f === "png" || f === "pages" ? ImageIcon : FileText);

/** Saving as a file: choose a format, then open, share or find the result. */
export function ExportSheet({ show, title, fallback, html, setup, comments, children, onClose, onToast }: { /** Choices of the text's own, above the formats. */ children?: React.ReactNode; show: boolean; title: string; fallback: string; html(fmt: OutFmt): string | Promise<string>; setup: PageSetup; comments?: OutComment[]; onClose(): void; onToast: Toast }) {
  const t = useT();
  const w = useW();
  const [busy, setBusy] = useState<OutFmt | null>(null);
  const [done, setDone] = useState<{ saved: Saved & { count?: number }; fmt: OutFmt } | null>(null);
  useEffect(() => {
    if (show) setDone(null);
  }, [show]);
  const make = async (fmt: OutFmt) => {
    setBusy(fmt);
    setDone(null);
    try {
      const { exportFile } = await import("./saveOut");
      setDone({ fmt, saved: await exportFile(fmt, title, fallback, await html(fmt), setup, loadSaveFolder() ?? "", comments) });
    } catch (e) {
      onToast(t.convertErrors[asConvertError(e).code], undefined, "error");
    } finally {
      setBusy(null);
    }
  };
  const failed = () => onToast(t.actionFailed, undefined, "error");
  return (
    <WSheet show={show} title={w.saveAs} onClose={onClose}>
      {children}
      <div className="w-fmts">
        {OUT_FMTS.map((f) => {
          const Icon = FMT_ICON(f);
          return (
            <button key={f} type="button" className="w-fmt" disabled={!!busy} aria-busy={busy === f} onClick={() => make(f)}>
              <Icon size={ICON.lg} aria-hidden />
              <strong>{w.fmts[f][0]}</strong>
              <small>{busy === f ? t.working : w.fmts[f][1]}</small>
            </button>
          );
        })}
      </div>
      {done && (
        <div className="w-saved" role="status">
          <span dir="auto">{(done.saved.count ?? 1) > 1 ? w.savedPages(done.saved.count!) : w.savedTo(done.saved.label ?? done.saved.name)}</span>
          <div className="w-actions">
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => openOutput(done.saved, OUT_MIME[done.fmt]).catch(failed)}>
              <ExternalLink size={ICON.sm} />
              {w.open}
            </button>
            {isAndroid() ? (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => shareOutput(done.saved, OUT_MIME[done.fmt]).catch(failed)}>
                <Share2 size={ICON.sm} />
                {w.share}
              </button>
            ) : (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => revealOutput(done.saved).catch(failed)}>
                <FolderOpen size={ICON.sm} />
                {w.reveal}
              </button>
            )}
          </div>
        </div>
      )}
      <p className="settings-hint">
        {w.saveHint}
        {!!comments?.length && ` ${w.commentsIn}`}
      </p>
    </WSheet>
  );
}

/** Prints the text through a PDF made from it (Android's print screen takes a saved file). */
export async function printRich(title: string, html: string, setup: PageSetup): Promise<void> {
  const [{ exportFile, outDeps }, { makeFile }, { openPdf }, { printDocument }] = await Promise.all([import("./saveOut"), import("./export"), import("../pdf/openPdf"), import("../reader/print")]);
  if (isAndroid()) {
    const s = await exportFile("pdf", title, title, html, setup);
    return void (await invoke("android_print", { uri: s.uri, name: s.name }));
  }
  const doc = await openPdf(await makeFile("pdf", title, html, setup, outDeps), undefined, { owned: true });
  try {
    await printDocument(doc, { kind: "path", path: "" }, `${title}.pdf`);
  } finally {
    doc.loadingTask.destroy().catch(() => {});
  }
}
