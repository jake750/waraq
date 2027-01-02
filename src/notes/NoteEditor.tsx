import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { EditorContent } from "@tiptap/react";
import { Selection } from "@tiptap/pm/state";
import {
  Archive, Minimize2, X, ArrowRight, Bell, BookOpen, Copy, CopyPlus, Download, Ellipsis, EyeOff, FileText, Folder as FolderIcon, History, LayoutTemplate, ListX, Maximize2, Palette, Pin, PinOff,
  Printer, Search, Share2, SquareX, Trash2, Eye, ArrowDownToLine, PencilLine, SpellCheck,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { useT } from "../i18n";
import { isAndroid } from "../platform";
import MoreMenu, { type MoreItem } from "../reader/MoreMenu";
import { BACK_SCREEN, useBack } from "../shell/back";
import { ICON } from "../shell/icons";
import { usePhone } from "../ui/breakpoints";
import Presence from "../ui/Presence";
import { copyText } from "../ui/clipboard";
import { liveText, NO_TEXT, plainOf, type Rich } from "../write/engine";
import { DEFAULT_SETUP, type PageSetup } from "../write/export";
import { readInk, type Drawing } from "../write/ink";
import { pickBlobs, pictureUrl } from "../write/media";
import { AudioBar, audioAt, ExportSheet, FindBar, LinkBar, linkAsk, PictureBar, pictureAt, printRich, type Toast } from "../write/parts";
import { attachFile, EquationSheet, ObjectBar, objectAt } from "../write/ObjectBar";
import Recorder, { canRecord } from "../write/Recorder";
import GrowText from "../write/GrowText";
import { useW } from "../write/strings";
import { insertPictures, useAutosave, useRich, useSpell, useTick } from "../write/useRich";
import WSheet, { AskSheet, type Ask } from "../write/WSheet";
import * as N from "./notes";
import NoteTools from "./NoteTools";
import { PaperSheet, ReminderSheet } from "./NoteSheets";
import type { NotesStore } from "./store";

const DrawSheet = lazy(() => import("../write/DrawSheet"));
const ScanSheet = lazy(() => import("../scan/ScanSheet"));

export const FONT_OF: Record<N.NoteFont, string> = { sans: "IBM Plex Sans Arabic", naskh: "Noto Naskh Arabic", ruqaa: "Aref Ruqaa", mono: "Courier New" };
export type Start = "draw" | "picture" | "camera" | "scan" | "voice" | "todo" | null;

type Props = {
  store: NotesStore;
  meta: N.NoteMeta;
  /** The same note as the list has it now: the list beside it can pin, colour, move or restore it. */
  here?: N.NoteMeta;
  doc: Rich;
  isNew: boolean;
  start: Start;
  /** Words searched for in the list: the note opens at the first of them. */
  query: string;
  /** Beside the list: closing gives the list the whole screen. */
  beside: boolean;
  folders: N.Folder[];
  onClose(): void;
  onLook(look: N.Look): void;
  onToast: Toast;
  onToDocs(title: string, doc: Rich): void;
  /** Lets the screen wait for the last save before it closes or locks this note. */
  flushRef: { current: (() => Promise<void>) | null };
};

export default function NoteEditor({ store, meta: first, here, doc, isNew, start, query, beside, folders, onClose, onLook, onToast, onToDocs, flushRef }: Props) {
  const t = useT();
  const w = useW();
  const [meta, setMeta] = useState(first);
  const metaRef = useRef(meta);
  const stored = useRef(!isNew);
  const [title, setTitle] = useState(first.title);
  const titleRef = useRef(title);
  const [reading, setReading] = useState(false);
  const [focus, setFocus] = useState(false);
  const [hideDone, setHideDone] = useState(false);
  const [menu, setMenu] = useState(false);
  const [folderMenu, setFolderMenu] = useState<{ x: number; y: number } | null>(null);
  const phone = usePhone();
  const [find, setFindBar] = useState<{ q: string; replace: boolean } | null>(query ? { q: query, replace: false } : null);
  const [sheet, setSheet] = useState<"paper" | "remind" | "save" | "versions" | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [draw, setDraw] = useState<{ start: Drawing | null; edit: boolean } | null>(null);
  const [scan, setScan] = useState(false);
  const [rec, setRec] = useState(false);
  const titleBox = useRef<HTMLTextAreaElement>(null);
  const gone = useRef(false);

  const [spell, setSpell] = useSpell();
  const editor = useRich({
    doc,
    placeholder: w.notePlaceholder,
    tags: true,
    taskLabel: w.todo,
    label: w.noteText,
    editable: !reading && !meta.trashed,
    onChange: () => auto.touch(),
    spell,
    onBadPicture: () => onToast(w.badPicture, undefined, "error"),
  });
  const [math, setMath] = useState<string | null>(null);
  useTick(editor);

  const auto = useAutosave(async () => {
    if (gone.current || !editor) return;
    const json = editor.getJSON();
    if (!stored.current && N.isEmptyNote(titleRef.current, json)) return;
    stored.current = true;
    const next = await store.save({ ...metaRef.current, title: titleRef.current }, json);
    // Only what the words decide: the colour or folder may have been changed while this was saving.
    const { snippet, text, tags, tasks, todos, audio, files, thumb, updated } = next;
    metaRef.current = { ...metaRef.current, title: next.title, snippet, text, tags, tasks, todos, audio, files, thumb, updated };
    if (!gone.current) setMeta(metaRef.current);
  });
  flushRef.current = auto.flush;

  useEffect(() => {
    if (!here || gone.current) return;
    metaRef.current = N.withWords(here, metaRef.current);
    setMeta(metaRef.current);
  }, [here]);

  const change = (patch: Partial<N.NoteMeta>) => {
    metaRef.current = { ...metaRef.current, ...patch };
    setMeta(metaRef.current);
    if (stored.current) void store.patch([meta.id], patch);
  };

  // Leaving: an empty note is not kept.
  const left = useRef(() => {});
  left.current = () => {
    if (gone.current || !editor) return;
    if (N.isEmptyNote(titleRef.current, editor.getJSON())) {
      gone.current = true;
      if (stored.current) void store.remove([meta.id]);
    }
  };
  useEffect(() => {
    gone.current = false;
    return () => left.current();
  }, []);
  const close = async () => {
    left.current();
    await auto.flush();
    onClose();
  };
  useBack(true, () => void close(), BACK_SCREEN);
  useBack(focus, () => setFocus(false), BACK_SCREEN);

  // On a phone the note takes the whole screen (the tabs go away); focus mode does so everywhere.
  useEffect(() => {
    if (beside && !focus) return;
    document.documentElement.dataset.writing = focus ? "focus" : "";
    return () => void delete document.documentElement.dataset.writing;
  }, [beside, focus]);

  const addPictures = async (o: { camera?: boolean }) => {
    const files = await pickBlobs("image/*", { multiple: !o.camera, camera: o.camera });
    if (editor && files.length && (await insertPictures(editor, files)) < files.length) onToast(w.badPicture, undefined, "error");
  };
  const voice = () => (canRecord() ? setRec(true) : onToast(w.noMic, undefined, "error"));
  const insert = { picture: () => void addPictures({}), camera: () => void addPictures({ camera: true }), scan: () => setScan(true), draw: () => setDraw({ start: null, edit: false }), voice, file: () => void (editor && attachFile(editor, onToast, w)) };

  // What the + menu asked for starts with the note; otherwise the cursor goes into the text.
  const began = useRef(false);
  useEffect(() => {
    if (!editor || began.current) return;
    began.current = true;
    // A template, or a task turned into a note (the task is gone by now), is kept though nothing is typed.
    if (isNew && !N.isEmptyNote(first.title, doc)) auto.touch();
    if (start === "draw") insert.draw();
    else if (start === "voice") insert.voice();
    else if (start === "scan") insert.scan();
    else if (start === "picture" || start === "camera") void addPictures({ camera: start === "camera" });
    else if (start === "todo") editor.chain().focus().toggleTaskList().run();
    else if (isNew) editor.commands.focus("end");
    // Opened to read: nothing is focused (no keyboard), but a picture or a drawing added now goes after the words.
    else editor.view.dispatch(editor.state.tr.setSelection(Selection.atEnd(editor.state.doc)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  const { text, counts } = editor ? liveText(editor.state.doc) : NO_TEXT;
  const full = () => [title.trim(), text].filter(Boolean).join("\n\n");
  const name = title.trim() || text.split("\n")[0]?.slice(0, 60) || w.note;
  const setup: PageSetup = { ...DEFAULT_SETUP, font: FONT_OF[meta.font], sizePt: [11, 12, 15][meta.size], lineHeight: meta.loose ? 2 : 1.6 };
  const html = () => `${title.trim() ? `<p data-role="title">${title.trim().replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!)}</p>` : ""}${editor!.getHTML()}`;
  const said = (p: Promise<unknown>, msg: string) => p.then(() => onToast(msg), () => onToast(t.actionFailed, undefined, "error"));
  const swap = (f: (d: Rich) => Rich) => editor?.commands.setContent(f(editor.getJSON()), { emitUpdate: true });
  const trash = async () => {
    await auto.flush();
    if (!stored.current) return onClose();
    // A hidden note has no trash to wait in.
    if (meta.sealed)
      return setAsk({
        title: w.deleteForever,
        label: w.deleteForeverSub(1),
        ok: w.deleteForever,
        value: "",
        empty: true,
        run: () => {
          gone.current = true;
          void store.remove([meta.id]).then(() => onToast(w.deleted(1)));
          onClose();
        },
      });
    void store.patch([meta.id], { trashed: Date.now() });
    onToast(w.movedToTrash(1), () => void store.patch([meta.id], { trashed: undefined }));
    onClose();
  };

  // Keys of the note (its own editing keys are the editor's).
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (document.querySelector('[aria-modal="true"]')) return;
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (mod && e.code === "KeyF") setFindBar({ q: find?.q ?? "", replace: false });
    else if (mod && e.code === "KeyH") setFindBar({ q: find?.q ?? "", replace: true });
    else if (mod && e.code === "KeyS") {
      void auto.flush();
      setSheet("save");
    } else if (mod && e.code === "KeyP") said(printRich(name, html(), setup), t.printPreparing);
    else if (mod && e.code === "KeyK" && editor) setAsk(linkAsk(editor, w));
    else if (e.key === "Escape" && !menu && !folderMenu) {
      if (focus) setFocus(false);
      else if (!beside) void close();
      else return;
    } else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => !e.defaultPrevented && keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  if (!editor) return null;
  const hasTasks = meta.tasks[1] > 0;
  const trashed = !!meta.trashed;
  const items: MoreItem[] = [
    { label: w.saveAs, icon: Download, run: () => setSheet("save"), group: 0, keys: "Ctrl S" },
    { label: w.copyText, icon: Copy, run: () => said(copyText(full()), t.copied), group: 0 },
    ...(isAndroid() ? [{ label: w.shareText, icon: Share2, run: () => said(invoke("android_share_text", { text: full(), title: name }), ""), group: 0 }] : []),
    { label: w.print, icon: Printer, run: () => said(printRich(name, html(), setup), ""), group: 0, keys: "Ctrl P" },
    { label: w.toDocs, icon: FileText, run: () => onToDocs(title.trim() || name, editor.getJSON()), group: 0 },
    { label: w.findIn, icon: Search, run: () => setFindBar({ q: "", replace: true }), group: 1, keys: "Ctrl F" },
    { label: w.readMode, icon: reading ? PencilLine : BookOpen, run: () => setReading(!reading), group: 1, checked: reading, toggle: true },
    { label: w.focusMode, icon: Maximize2, run: () => setFocus(!focus), group: 1, checked: focus, toggle: true },
    { label: w.spell, icon: SpellCheck, run: () => (setSpell(!spell), onToast(spell ? w.spellOff : w.spellOn)), group: 1, checked: spell, toggle: true },
    ...(hasTasks
      ? [
          { label: w.hideDone, icon: hideDone ? Eye : EyeOff, run: () => setHideDone(!hideDone), group: 2, checked: hideDone, toggle: true },
          { label: w.doneLast, icon: ArrowDownToLine, run: () => swap(N.doneLast), group: 2 },
          { label: w.uncheckAll, icon: SquareX, run: () => swap(N.uncheckAll), group: 2 },
          { label: w.dropDone, icon: ListX, run: () => swap(N.dropDone), group: 2 },
        ]
      : []),
    { label: w.versions, icon: History, run: () => setSheet("versions"), group: 3 },
    { label: w.duplicate, icon: CopyPlus, run: () => said(auto.flush().then(() => store.duplicate(meta.id, w.copyOf)), w.duplicated), group: 3 },
    { label: w.asTemplate, icon: LayoutTemplate, run: () => setAsk({ title: w.asTemplate, label: w.name, value: name, ok: w.save, run: (v) => (store.setTemplates([{ id: meta.id + Date.now().toString(36), title: v, doc: editor.getJSON() }, ...store.get().templates]), onToast(w.templateSaved)) }), group: 3 },
    ...(meta.sealed
      ? [{ label: w.unhide, icon: Eye, run: () => void auto.flush().then(() => store.reveal(meta.id)).then(() => (onToast(w.unhidden), onClose())), group: 4 }]
      : [
          { label: meta.archived ? w.unarchive : w.archive, icon: Archive, run: () => (change({ archived: !meta.archived }), onToast(meta.archived ? w.unarchived : w.archivedMsg(1)), !meta.archived && onClose()), group: 4 },
          {
            label: w.hide,
            icon: EyeOff,
            run: () => {
              if (!store.get().hidden) return onToast(w.hideFirst);
              void auto.flush().then(() => store.hide(meta.id)).then(() => (onToast(w.hiddenMsg), onClose()));
            },
            group: 4,
          },
        ]),
    { label: w.toTrash, icon: Trash2, run: () => void trash(), group: 4 },
  ];
  const folder = folders.find((f) => f.id === meta.folder);
  const due = meta.remind && (meta.remind.repeat || meta.remind.at > Date.now());

  return (
    <section className="nt-editor" data-paper={meta.paper} data-color={meta.color} data-hide-done={hideDone || undefined} aria-label={name}>
      <header className="w-bar">
        {focus ? (
          <button type="button" className="icon-btn" onClick={() => setFocus(false)} aria-label={w.focusOff} title={w.focusOff}>
            <Minimize2 size={ICON.md} />
          </button>
        ) : (
          <button type="button" className="icon-btn" onClick={() => void close()} aria-label={beside ? t.close : w.back} title={beside ? t.close : w.back}>
            {beside ? <X size={ICON.md} /> : <ArrowRight size={ICON.md} className="nt-back" />}
          </button>
        )}
        <span className="w-state" role="status">
          {trashed ? w.inTrash : auto.state === "saved" ? "" : w.saving}
        </span>
        <span className="w-grow" />
        {trashed ? (
          <>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => (change({ trashed: undefined }), onToast(w.restored(1)), onClose())}>
              {w.restore}
            </button>
          </>
        ) : (
          <>
            {!meta.sealed && (
              <button type="button" className="icon-btn" aria-pressed={!!meta.pinned} onClick={() => change({ pinned: !meta.pinned })} aria-label={meta.pinned ? w.unpin : w.pin} title={meta.pinned ? w.unpin : w.pin}>
                {meta.pinned ? <PinOff size={ICON.md} /> : <Pin size={ICON.md} />}
              </button>
            )}
            {!meta.sealed && (
              <button type="button" className="icon-btn" aria-pressed={!!due} onClick={() => setSheet("remind")} aria-label={w.reminder} title={w.reminder}>
                <Bell size={ICON.md} />
              </button>
            )}
            <button type="button" className="icon-btn" onClick={() => setSheet("paper")} aria-label={w.look} title={w.look}>
              <Palette size={ICON.md} />
            </button>
            <div className="tone-wrap">
              <button type="button" className="icon-btn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)} aria-label={t.moreActions} title={t.moreActions}>
                <Ellipsis size={ICON.md} />
              </button>
              <Presence show={menu}>
                <MoreMenu items={items} onClose={() => setMenu(false)} />
              </Presence>
            </div>
          </>
        )}
      </header>
      {find && <FindBar key={String(find.replace)} editor={editor} start={find.q} replace={find.replace} onClose={() => (setFindBar(null), editor.commands.focus())} onToast={onToast} />}
      <div className="nt-scroll" onClick={(e) => e.target === e.currentTarget && !reading && editor.commands.focus("end")}>
        <div className="nt-page" data-font={meta.font} data-size={meta.size} data-loose={meta.loose || undefined} data-width={meta.width}>
          <GrowText
            inputRef={titleBox}
            className="nt-title"
            dir={title ? "auto" : undefined}
            value={title}
            placeholder={w.titlePlaceholder}
            aria-label={w.titlePlaceholder}
            readOnly={reading || trashed}
            onChange={(e) => {
              const v = e.target.value.replace(/\n/g, " ");
              setTitle(v);
              titleRef.current = v;
              auto.touch();
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && !(e.key === "ArrowDown" && e.currentTarget.selectionStart === title.length)) return;
              e.preventDefault();
              editor.commands.focus("start");
            }}
          />
          <p className="nt-meta">
            <span>{new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(meta.updated)}</span>
            <span title={w.words(counts.words)}>{w.chars(counts.chars)}</span>
            {!meta.sealed && (
              <span className="tone-wrap">
                <button type="button" className="nt-folder" data-color={folder?.color} aria-haspopup="menu" aria-expanded={!!folderMenu} onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setFolderMenu({ x: getComputedStyle(e.currentTarget).direction === "rtl" ? r.right : r.left, y: r.bottom + 6 });
                }}>
                  <FolderIcon size={ICON.sm} aria-hidden />
                  <bdi>{folder?.name ?? w.noFolder}</bdi>
                </button>
                {folderMenu && <MoreMenu label={w.folder} at={phone ? null : folderMenu} onClose={() => setFolderMenu(null)} items={[{ label: w.noFolder, run: () => change({ folder: null }), checked: !folder }, ...folders.map((f) => ({ label: f.name, run: () => change({ folder: f.id }), checked: f.id === meta.folder }))]} />}
              </span>
            )}
            {due && (
              <button type="button" className="nt-folder" onClick={() => setSheet("remind")}>
                <Bell size={ICON.sm} aria-hidden />
                {new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(meta.remind!.repeat ? N.nextTime(meta.remind!.at, meta.remind!.repeat, Date.now()) : meta.remind!.at)}
              </button>
            )}
          </p>
          <EditorContent editor={editor} className="nt-text" />
        </div>
      </div>
      {rec && (
        <Recorder
          onClose={() => setRec(false)}
          onFail={() => onToast(w.noMic, undefined, "error")}
          onDone={(src, secs) => setAsk({ title: w.recName, label: w.name, value: `${w.voice} ${new Intl.DateTimeFormat(t.locale, { dateStyle: "short", timeStyle: "short" }).format(Date.now())}`, ok: w.save, empty: true, run: (n) => editor.chain().focus().insertAudio({ src, secs, name: n || w.voice }).run() })}
        />
      )}
      <LinkBar editor={editor} onAsk={setAsk} />
      <EquationSheet start={math} onClose={() => setMath(null)} onDone={(src) => (setMath(null), editor.chain().focus().updateAttributes("equation", { src }).run())} />
      {!reading && !trashed && (pictureAt(editor) ? <PictureBar editor={editor} onAsk={setAsk} onToast={onToast} onEditInk={(d) => setDraw({ start: d, edit: true })} /> : audioAt(editor) ? <AudioBar editor={editor} onAsk={setAsk} onToast={onToast} /> : objectAt(editor) ? <ObjectBar editor={editor} onAsk={setAsk} onToast={onToast} onEquation={setMath} /> : <NoteTools editor={editor} insert={insert} onAsk={setAsk} locale={t.locale} />)}

      <PaperSheet show={sheet === "paper"} look={meta} onClose={() => setSheet(null)} onLook={(l) => (change(l), onLook({ color: meta.color, paper: meta.paper, font: meta.font, size: meta.size, loose: meta.loose, width: meta.width, ...l }))} />
      <ReminderSheet show={sheet === "remind"} remind={meta.remind} onClose={() => setSheet(null)} onSet={(remind) => (change({ remind }), onToast(remind ? w.reminderSet(new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(remind.at)) : w.reminderOff))} onToast={onToast} />
      <ExportSheet show={sheet === "save"} title={name} fallback={w.note} html={html} setup={setup} onClose={() => setSheet(null)} onToast={onToast} />
      <VersionsSheet show={sheet === "versions"} load={() => store.body(meta.id).then((b) => b?.versions ?? [])} onClose={() => setSheet(null)} onPick={(v) => (editor.commands.setContent(v.doc, { emitUpdate: true }), setSheet(null), onToast(w.versionBack))} />
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      {draw && (
        <Suspense fallback={null}>
          <DrawSheet
            start={draw.start}
            onClose={() => setDraw(null)}
            onDone={(d, src) => {
              setDraw(null);
              const attrs = { src, ink: JSON.stringify(d) };
              if (draw.edit && editor.isActive("image") && readInk(editor.getAttributes("image").ink)) editor.chain().updateAttributes("image", attrs).run();
              else editor.chain().focus().insertContent([{ type: "image", attrs }, { type: "paragraph" }]).run();
            }}
          />
        </Suspense>
      )}
      {scan && (
        <Suspense fallback={null}>
          <ScanSheet
            onClose={() => setScan(false)}
            onDone={async (pages) => {
              setScan(false);
              const nodes = await Promise.all(pages.map(async (p) => ({ type: "image", attrs: { src: await pictureUrl(new Blob([p.jpeg as BlobPart], { type: "image/jpeg" })) } })));
              editor.chain().focus().insertContent([...nodes, { type: "paragraph" }]).run();
            }}
          />
        </Suspense>
      )}
    </section>
  );
}

/** Earlier versions, newest first, with their first lines; choosing one puts it back (Undo returns). */
export function VersionsSheet({ show, load, onPick, onClose }: { show: boolean; load(): Promise<{ at: number; title: string; doc: Rich }[]>; onPick(v: { at: number; title: string; doc: Rich }): void; onClose(): void }) {
  const t = useT();
  const w = useW();
  const [list, setList] = useState<{ at: number; title: string; doc: Rich }[] | null>(null);
  const read = useRef(load);
  read.current = load;
  useEffect(() => {
    if (show) read.current().then(setList, () => setList([]));
  }, [show]);
  return (
    <WSheet show={show} title={w.versions} onClose={onClose}>
      {list?.length === 0 && <p className="settings-hint">{w.versionsNone}</p>}
      <ul className="w-versions">
        {list?.map((v) => (
          <li key={v.at}>
            <div>
              <strong>{new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(v.at)}</strong>
              <p dir="auto">{plainOf(v.doc).slice(0, 160) || w.empty}</p>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onPick(v)}>
              {w.restore}
            </button>
          </li>
        ))}
      </ul>
    </WSheet>
  );
}
