// The editor both screens share: its options, what pasting and dropping do, and saving behind the
// writing without ever losing the last words.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useEditor, type AnyExtension, type Editor } from "@tiptap/react";
import { NodeSelection, Selection } from "@tiptap/pm/state";
import { richExtensions, type Rich } from "./engine";
import { pictureUrl } from "./media";
import { loadToolOpts, saveToolOpts } from "../prefs";
import { cleanPaste } from "./paste";

/** Whether the system's spelling check underlines words, in both writing sections. */
export function useSpell(): [boolean, (on: boolean) => void] {
  const [on, set] = useState(() => loadToolOpts("write", { spell: true }).spell);
  return [on, (v) => (set(v), saveToolOpts("write", { spell: v }))];
}

export async function insertPictures(editor: Editor, files: Blob[], pos?: number): Promise<number> {
  let done = 0;
  for (const f of files) {
    const src = await pictureUrl(f).catch(() => null);
    if (!src || editor.isDestroyed) continue;
    const alt = "name" in f ? String(f.name).replace(/\.[^.]+$/, "") : "";
    const node = { type: "image", attrs: { src, alt: /^(image|IMG[_-]?\d*|\d+)$/i.test(alt) ? "" : alt } };
    if (pos !== undefined) editor.commands.insertContentAt(pos, node);
    else editor.chain().insertContent([node, { type: "paragraph" }]).run();
    done++;
  }
  return done;
}

const pictures = (list: FileList | undefined | null) => [...(list ?? [])].filter((f) => f.type.startsWith("image/"));

/** The text with a line to type on at its end, so the editor adds none itself (that would be undoable). */
const withLastLine = (doc: Rich): Rich => (/^(paragraph|turned)$/.test(doc.content?.at(-1)?.type ?? "") ? doc : { ...doc, content: [...(doc.content ?? []), { type: "paragraph" }] });

export function useRich(o: { doc: Rich; placeholder: string; tags?: boolean; taskLabel: string; editable?: boolean; spell?: boolean; label: string; autofocus?: boolean; extra?(): AnyExtension[]; onChange(e: Editor): void; onBadPicture(): void }): Editor | null {
  const live = useRef(o);
  live.current = o;
  const editor = useEditor({
    extensions: [...richExtensions({ placeholder: o.placeholder, tags: o.tags, taskLabel: o.taskLabel }), ...(o.extra?.() ?? [])],
    content: withLastLine(o.doc),
    textDirection: "auto",
    editable: o.editable ?? true,
    autofocus: o.autofocus ? "end" : false,
    onCreate: ({ editor }) => {
      // A text that starts with a picture opens with the picture selected: put the cursor in the words.
      const { doc, selection, tr } = editor.state;
      const words = selection instanceof NodeSelection && Selection.findFrom(doc.resolve(0), 1, true);
      if (words) editor.view.dispatch(tr.setSelection(words));
    },
    onUpdate: ({ editor }) => live.current.onChange(editor),
    editorProps: {
      attributes: () => ({ class: "rt", spellcheck: String(live.current.spell ?? true), "aria-label": o.label, role: "textbox", "aria-multiline": "true" }),
      transformPastedHTML: cleanPaste,
      handlePaste: (_, e) => {
        const files = pictures(e.clipboardData?.files);
        // Word puts a picture of the text beside the text: the text wins.
        if (!files.length || e.clipboardData?.types.includes("text/html")) return false;
        void insertPictures(ref.current!, files).then((n) => n < files.length && live.current.onBadPicture());
        return true;
      },
      handleDrop: (view, e) => {
        const files = pictures(e.dataTransfer?.files);
        if (!files.length) return false;
        e.preventDefault();
        const pos = view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos;
        void insertPictures(ref.current!, files, pos).then((n) => n < files.length && live.current.onBadPicture());
        return true;
      },
    },
  });
  const ref = useRef(editor);
  ref.current = editor;
  useEffect(() => {
    editor?.setEditable(o.editable ?? true, false);
  }, [editor, o.editable]);
  useEffect(() => {
    // An empty step makes the editor read its attributes again.
    if (editor && editor.view.dom.getAttribute("spellcheck") !== String(o.spell ?? true)) editor.view.dispatch(editor.state.tr);
  }, [editor, o.spell]);
  return editor;
}

/** Redraws the caller (a toolbar) when the text or the cursor changes, at most once a frame. */
export function useTick(editor: Editor | null): void {
  const [store] = useState(() => {
    let n = 0;
    return { get: () => n, bump: () => void n++ };
  });
  useSyncExternalStore((redraw) => {
    if (!editor) return () => {};
    let frame = 0;
    const on = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        store.bump();
        redraw();
      });
    };
    editor.on("transaction", on);
    editor.on("focus", on);
    editor.on("blur", on);
    return () => {
      cancelAnimationFrame(frame);
      editor.off("transaction", on);
      editor.off("focus", on);
      editor.off("blur", on);
    };
  }, store.get);
}

export type SaveState = "saved" | "saving" | "waiting";
/**
 * Saves a moment after the last change, and at once when the app is hidden or the screen is left.
 * `touch()` says something changed; `flush()` saves now and waits for it.
 */
export function useAutosave(save: () => Promise<void>, wait = 800) {
  const [state, setState] = useState<SaveState>("saved");
  const run = useRef(save);
  run.current = save;
  const api = useRef({
    timer: 0,
    dirty: false,
    busy: Promise.resolve(),
    alive: true,
    say(s: SaveState) {
      if (this.alive) setState(s);
    },
    touch() {
      this.dirty = true;
      this.say("waiting");
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => void this.flush(), wait);
    },
    flush(): Promise<void> {
      clearTimeout(this.timer);
      if (!this.dirty) return this.busy;
      this.dirty = false;
      this.say("saving");
      // The text is read now, before the screen it is on goes away.
      const job = run.current();
      this.busy = Promise.all([this.busy, job]).then(
        () => this.say(this.dirty ? "waiting" : "saved"),
        () => this.say("waiting"),
      );
      return this.busy;
    },
  }).current;
  useEffect(() => {
    api.alive = true;
    const onHide = () => document.visibilityState === "hidden" && void api.flush();
    const onGo = () => void api.flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onGo);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onGo);
      api.alive = false;
      void api.flush();
    };
  }, [api]);
  return { state, touch: () => api.touch(), flush: () => api.flush() };
}
