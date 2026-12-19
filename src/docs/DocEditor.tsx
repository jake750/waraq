import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NodeSelection } from "@tiptap/pm/state";
import { EditorContent } from "@tiptap/react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowRight, Bold, Brush as BrushIcon, CalendarDays, ChevronDown, CirclePlay, Code, Columns2, CopyPlus, Download, EllipsisVertical, Eraser, FilePlus2,
  FolderOpen, Highlighter, History, ImagePlus, IndentDecrease, IndentIncrease, Info, Italic, Keyboard, LayoutTemplate, Link2, List, ListChecks, ListOrdered, ListTree, MessageSquarePlus, MessageSquareText, Minus,
  Palette, PenLine, PilcrowLeft, PilcrowRight, Plus, Printer, Quote, Redo2, Scissors, Search, SeparatorHorizontal, Settings2, Smile, Sigma, SquareCode, Star, Strikethrough, Subscript, Superscript, Table, TableOfContents,
  Trash2, Type, Underline, Undo2, UnfoldVertical, X, Baseline, Asterisk, Bookmark as BookmarkIcon, CircleDot, Maximize, Milestone, Minimize, Radical, RefreshCw, Signature, SpellCheck, type LucideIcon,
} from "lucide-react";
import { useT } from "../i18n";
import { isMac } from "../platform";
import { loadToolOpts, saveToolOpts } from "../prefs";
import MoreMenu, { type MoreItem } from "../reader/MoreMenu";
import { canSpeak, deviceVoice, langOf, pieces } from "../reader/speech";
import { BACK_SCREEN, useBack } from "../shell/back";
import { ICON } from "../shell/icons";
import ShortcutsDialog from "../shell/Shortcuts";
import { copyText } from "../ui/clipboard";
import Presence from "../ui/Presence";
import { onRovingKey } from "../ui/roving";
import { countText, eachNode, plainOf, type Rich } from "../write/engine";
import type { PageSetup } from "../write/export";
import { deviceFaces, FACES, writesArabic } from "../write/fonts";
import { readInk, type Drawing } from "../write/ink";
import { newItemId } from "../write/library";
import { blobUrl, pickBlobs } from "../write/media";
import { EquationSheet, ObjectBar, objectAt } from "../write/ObjectBar";
import { cleanStyles, stylesCss, type StyleKey } from "../write/styles";
import { bookmarksOf, stepAt } from "../write/blocks";
import { setFullscreen } from "../reader/fullscreen";
import { headingsOf } from "../write/nodes";
import { ExportSheet, FindBar, keepFocus, LinkBar, linkAsk, PictureBar, pictureAt, printRich, type Toast } from "../write/parts";
import { useW } from "../write/strings";
import { insertPictures, useAutosave, useRich, useSpell, useTick } from "../write/useRich";
import WSheet, { AskSheet, type Ask } from "../write/WSheet";
import { VersionsSheet } from "../notes/NoteEditor";
import { SWAPS, type Comment, type DocBody, type DocMeta, type Swap, type TextFix } from "./docs";
import { CharSheet, ColorPick, CommandSheet, Comments, CountSheet, Outline, Pop, Ruler, SetupSheet, TablePick, TypingSheet, type DocMenu } from "./DocParts";
import { pageBox, Pages, setPages } from "./pages";
import type { DocsStore } from "./store";
import { evenColumns, paintBrush, readStyle, runFix, sortTable, takeBrush, Typing, type Brush } from "./typing";

const DrawSheet = lazy(() => import("../write/DrawSheet"));
// The signatures saved in the PDF editor; its styles come with it.
const SignaturePad = lazy(() => Promise.all([import("../editor/SignaturePad"), import("../editor/editor.css")]).then(([m]) => m));

type Prefs = { paged: boolean; ruler: boolean; dark: boolean; marks: boolean; scale: number; live: boolean; auto: boolean; quotes: boolean };
const PREFS: Prefs = { paged: true, ruler: true, dark: false, marks: false, scale: 0, live: false, auto: true, quotes: true };
/** `scale`: the page's zoom; FIT: no wider than the window, never over 100%; FILL: as wide as the window. */
const FIT = 0;
const FILL = -1;
const ZOOMS = [0.5, 0.75, 0.9, 1, 1.25, 1.5, 2];
const STYLE_LOOK: Record<StyleKey | "body", React.CSSProperties> = {
  body: {}, title: { fontSize: "1.5rem" }, subtitle: { fontSize: "1.1rem", opacity: 0.75 },
  h1: { fontSize: "1.35rem", fontWeight: 700 }, h2: { fontSize: "1.2rem", fontWeight: 700 }, h3: { fontSize: "1.08rem", fontWeight: 700 }, h4: { fontWeight: 700 }, h5: { fontSize: "0.9rem", fontWeight: 700 }, h6: { fontSize: "0.85rem", fontWeight: 600, opacity: 0.75 },
  caption: { fontSize: "0.82rem", opacity: 0.75 },
};
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72];
const LIST_MARKS: [string | null, "bulletList" | "orderedList", string][] = [
  ["disc", "bulletList", "●"], ["circle", "bulletList", "○"], ["square", "bulletList", "■"], ['"– "', "bulletList", "–"], ['"✓ "', "bulletList", "✓"],
  ["decimal", "orderedList", "1. 2. 3."], ["arabic-indic", "orderedList", "١. ٢. ٣."], ["waraq-abjad", "orderedList", "أ. ب. ج."], ["lower-alpha", "orderedList", "a. b. c."], ["upper-roman", "orderedList", "I. II. III."],
];

type Props = {
  store: DocsStore;
  meta: DocMeta;
  body: DocBody;
  isNew: boolean;
  query: string;
  phone: boolean;
  onClose(): void;
  onNew(): void;
  onOpenFile(): void;
  onCopy(id: string): void;
  onToast: Toast;
  flushRef: { current: (() => Promise<void>) | null };
};

export default function DocEditor({ store, meta: first, body, isNew, query, phone, onClose, onNew, onOpenFile, onCopy, onToast, flushRef }: Props) {
  const t = useT();
  const w = useW();
  const [meta, setMeta] = useState(first);
  const metaRef = useRef(meta);
  const stored = useRef(!isNew);
  const [title, setTitle] = useState(first.title);
  const [setup, setSetupState] = useState(body.setup);
  const [comments, setCommentsState] = useState(body.comments);
  const [goal, setGoalState] = useState(body.goal ?? 0);
  const side = useRef({ title, setup, comments, goal });
  const [prefs, setPrefsState] = useState(() => loadToolOpts("docs", PREFS as Prefs & Record<string, unknown>) as Prefs);
  const setPrefs = (p: Partial<Prefs>) => {
    const next = { ...prefs, ...p };
    setPrefsState(next);
    saveToolOpts("docs", next);
  };
  const [mine, setMineState] = useState<Swap[]>(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem("waraq.docSwaps") ?? "[]");
      return Array.isArray(v) ? v.filter((s): s is Swap => typeof s?.from === "string" && typeof s?.to === "string") : [];
    } catch {
      return [];
    }
  });
  const typing = useRef({ swaps: [] as Swap[], quotes: true });
  typing.current = { swaps: [...mine, ...(prefs.auto ? SWAPS : [])], quotes: prefs.quotes };
  const [pages, setPagesCount] = useState(1);
  const [reading, setReading] = useState(false);
  const [focus, setFocus] = useState(false);
  const [panel, setPanel] = useState<"outline" | "comments" | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [room, setRoom] = useState(0);
  const [find, setFind] = useState<{ q: string; replace: boolean } | null>(query ? { q: query, replace: false } : null);
  const [sheet, setSheet] = useState<"save" | "setup" | "versions" | "count" | "commands" | "typing" | "keys" | "details" | "marks" | "para" | null>(null);
  const [chars, setChars] = useState<"symbol" | "emoji" | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [draw, setDraw] = useState<{ start: Drawing | null; edit: boolean } | null>(null);
  const [brush, setBrush] = useState<Brush | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [math, setMath] = useState<{ start: string; edit: boolean } | null>(null);
  const [signing, setSigning] = useState(false);
  const [full, setFull] = useState(false);
  const [spell, setSpell] = useSpell();
  const desk = useRef<HTMLDivElement>(null);
  const gone = useRef(false);
  const paged = prefs.paged && !phone && setup.columns === 1;

  const editor = useRich({
    doc: body.doc,
    placeholder: w.docPlaceholder,
    taskLabel: w.todo,
    label: w.docText,
    editable: !reading && !first.trashed,
    extra: () => [Pages.configure({ onPages: (p) => setPagesCount(p.pages) }), Typing.configure({ get: () => typing.current })],
    spell,
    onChange: () => auto.touch(),
    onBadPicture: () => onToast(w.badPicture, undefined, "error"),
  });
  useTick(editor);

  const auto = useAutosave(async () => {
    if (gone.current || !editor) return;
    const doc = editor.getJSON();
    const s = side.current;
    if (!stored.current && !s.title.trim() && !plainOf(doc)) return;
    stored.current = true;
    const next = await store.save({ ...metaRef.current, title: s.title }, { doc, setup: s.setup, comments: s.comments, goal: s.goal, at: editor.state.selection.from });
    metaRef.current = { ...metaRef.current, title: next.title, text: next.text, words: next.words, preview: next.preview, color: next.color, updated: next.updated };
    if (!gone.current) setMeta(metaRef.current);
  }, 1000);
  flushRef.current = auto.flush;
  const change = (patch: Partial<DocMeta>) => {
    metaRef.current = { ...metaRef.current, ...patch };
    setMeta(metaRef.current);
    if (stored.current) void store.patch([meta.id], patch);
  };
  const keepSide = (p: Partial<typeof side.current>) => {
    side.current = { ...side.current, ...p };
    auto.touch();
  };
  const setSetup = (p: Partial<PageSetup>) => {
    const next = { ...side.current.setup, ...p };
    setSetupState(next);
    keepSide({ setup: next });
  };
  const setComments = (c: Comment[]) => {
    setCommentsState(c);
    keepSide({ comments: c });
  };

  useEffect(() => {
    if (editor) setPages(editor, paged ? setup : null);
  }, [editor, paged, setup]);
  const close = async () => {
    await auto.flush();
    onClose();
  };
  useBack(true, () => (full ? setFull(false) : focus ? setFocus(false) : void close()), BACK_SCREEN);
  // Full screen: the window without its bars, the document as it is. Left with the document.
  useEffect(() => {
    if (!full) return;
    void setFullscreen(true);
    const on = () => !document.fullscreenElement && !("__TAURI_INTERNALS__" in window) && setFull(false);
    document.addEventListener("fullscreenchange", on);
    return () => {
      document.removeEventListener("fullscreenchange", on);
      void setFullscreen(false);
    };
  }, [full]);
  // The document has the window to itself: the tabs go away, the sidebar folds.
  useEffect(() => {
    document.documentElement.dataset.writing = focus ? "focus" : "";
    return () => void delete document.documentElement.dataset.writing;
  }, [focus]);
  // Back to where the cursor was last time.
  useEffect(() => {
    if (!editor || query) return;
    const at = Math.min(body.at ?? 0, editor.state.doc.content.size);
    if (isNew || at <= 1) {
      if (isNew && !phone) editor.commands.focus("start");
    } else editor.chain().setTextSelection(at).focus(undefined, { scrollIntoView: true }).run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  const say = useRef(0);
  useEffect(() => () => void (say.current++, deviceVoice().stop()), []);
  const readAloud = async () => {
    if (!editor) return;
    const run = ++say.current;
    if (speaking) {
      deviceVoice().stop();
      return setSpeaking(false);
    }
    setSpeaking(true);
    const { from, to, empty } = editor.state.selection;
    const text = empty ? plainOf(editor.getJSON()) : editor.state.doc.textBetween(from, to, "\n");
    try {
      for (const p of text.split("\n").flatMap((l) => pieces(l))) {
        if (run !== say.current) return;
        await deviceVoice().speak(p, langOf(p));
      }
    } catch {
      if (run === say.current) onToast(t.speechFailed, undefined, "error");
    } finally {
      if (run === say.current) setSpeaking(false);
    }
  };

  const text = editor ? plainOf(editor.getJSON()) : "";
  const counts = useMemo(() => countText(text), [text]);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const on = (e: KeyboardEvent) => !e.defaultPrevented && keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  // A bar that comes or goes above the page (the table's) must not move the words under the pointer.
  const deskTop = useRef(0);
  const extraBar = !!editor && (editor.isActive("table") || !!stepAt(editor));
  const barWas = useRef(extraBar);
  useLayoutEffect(() => {
    const el = desk.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (barWas.current !== extraBar) el.scrollTop += top - deskTop.current;
    barWas.current = extraBar;
    deskTop.current = top;
  });
  // The room the page has, for a zoom that follows the window.
  useEffect(() => {
    const el = desk.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const see = new ResizeObserver(() => setRoom(el.clientWidth));
    see.observe(el);
    return () => see.disconnect();
  }, [editor]);
  if (!editor) return null;

  const fit = room ? Math.floor(Math.max(0.4, (room - 48) / pageBox(setup).w) * 100) / 100 : 1;
  const zoom = prefs.scale > 0 ? prefs.scale : prefs.scale === FILL ? Math.min(2, fit) : Math.min(1, fit);
  const name = title.trim() || text.split("\n")[0]?.slice(0, 60) || w.untitled;
  const c = () => editor.chain().focus();
  const said = (p: Promise<unknown>, msg: string) => p.then(() => onToast(msg || null), () => onToast(t.actionFailed, undefined, "error"));
  const html = () => editor.getHTML();
  const print = () => {
    onToast(t.printPreparing);
    said(printRich(name, html(), setup), "");
  };
  const addPicture = async () => {
    const files = await pickBlobs("image/*", { multiple: true });
    if (files.length && (await insertPictures(editor, files)) < files.length) onToast(w.badPicture, undefined, "error");
  };
  const date = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(t.locale, o).format(Date.now());
  const comment = () => {
    const { from, to, empty } = editor.state.selection;
    if (empty) return onToast(w.commentSelect);
    const quote = editor.state.doc.textBetween(from, to, " ").slice(0, 200);
    setAsk({
      title: w.comment,
      label: w.commentLabel,
      ok: w.add,
      run: (v) => {
        const id = newItemId();
        editor.chain().setTextSelection({ from, to }).setComment(id).run();
        setComments([{ id, quote, text: v, at: Date.now() }, ...side.current.comments]);
        setPanel("comments");
      },
    });
  };
  const fix = (f: TextFix) => onToast(w.fixed(runFix(editor, f)));
  const trash = async () => {
    await auto.flush();
    if (stored.current) {
      void store.patch([meta.id], { trashed: Date.now() });
      onToast(w.docTrashed, () => void store.patch([meta.id], { trashed: undefined }));
    }
    onClose();
  };
  const nakedPictures = () => {
    let n = 0;
    eachNode(editor.getJSON(), (x) => x.type === "image" && !x.attrs?.alt && n++);
    return n;
  };
  const footnote = () => setAsk({ title: w.footnote, label: w.footnoteLabel, ok: w.add, run: (v) => c().insertFootnote(v).run() });
  const status = () => {
    const at = editor.state.selection.from;
    c().insertStatus("doing", w.statuses.doing).run();
    // Selected, so its bar offers the other states.
    if (editor.state.doc.nodeAt(at)?.type.name === "status") editor.commands.setNodeSelection(at);
  };
  const timeline = () => {
    const day = (n: number) => new Intl.DateTimeFormat(t.locale, { dateStyle: "medium" }).format(Date.now() + n * 86_400_000);
    c().insertTimeline([0, 7, 14].map((n) => ({ date: day(n), text: w.timelineText }))).run();
  };
  const places = bookmarksOf(editor.state.doc);
  const heads = headingsOf(editor.state.doc);
  const inTable = editor.isActive("table");
  const styleNow = () => {
    const role = editor.getAttributes("paragraph").role as string | null;
    if (role) return role;
    const h = [1, 2, 3, 4, 5, 6].find((l) => editor.isActive("heading", { level: l }));
    return h ? `h${h}` : "body";
  };
  // The size of the words at the cursor: their own, their style's, or what the page draws that style at.
  const sizeOfStyle = () => {
    const { $from } = editor.state.selection;
    const el = $from.depth ? editor.view.nodeDOM($from.before()) : null;
    return el instanceof HTMLElement ? Math.round(parseFloat(getComputedStyle(el).fontSize) * 7.5) / 10 : setup.sizePt;
  };
  const look = setup.styles?.[styleNow() as StyleKey];
  const fontSize = parseFloat(String(editor.getAttributes("textStyle").fontSize ?? "")) || look?.sizePt || (styleNow() === "body" ? setup.sizePt : sizeOfStyle());
  const setSize = (v: number) => c().setFontSize(`${Math.max(6, Math.min(96, v))}pt`).run();
  const styleName = (v: string) => (v === "body" ? w.body : v === "title" ? w.docTitle : v === "subtitle" ? w.docSubtitle : v === "caption" ? w.caption : w.heading(v.slice(1)));
  const updateStyle = () => {
    const k = styleNow() as StyleKey;
    setSetup({ styles: cleanStyles({ ...setup.styles, [k]: readStyle(editor, setup.styles?.[k]) }) });
    onToast(w.styleUpdated(styleName(k)));
  };
  const setStyle = (v: string) => {
    const l = /^h(\d)$/.exec(v)?.[1];
    if (l) c().setBlock({ role: null }).setHeading({ level: Number(l) as 1 }).run();
    else c().setParagraph().setBlock({ role: v === "body" ? null : v }).run();
  };
  const stepPast = () => {
    const s = editor.state.selection;
    if (s instanceof NodeSelection) editor.commands.setTextSelection(s.to);
  };
  const face = (editor.getAttributes("textStyle").fontFamily as string | undefined)?.replace(/["']/g, "").split(",")[0] ?? look?.font ?? setup.font;
  // With nothing written yet it is the document's own; otherwise the selected words', or what is typed next.
  const setFace = (f: string) => (editor.state.selection.empty && !text ? setSetup({ font: f }) : c().setFontFamily(f).run());
  const openMenu = (id: string) => (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({ id, x: document.dir === "rtl" ? r.right : r.left, y: r.bottom + 4 });
  };
  const mod = isMac() ? "⌘" : "Ctrl ";
  const item = (label: string, icon: LucideIcon | undefined, run: () => void, group = 0, keys?: string, checked?: boolean): MoreItem => ({ label, icon, run, group, keys: keys && keys.replace("Mod", mod), ...(checked === undefined ? {} : { checked, toggle: true }) });

  const menus: DocMenu[] = [
    {
      id: "file",
      title: w.mFile,
      items: [
        item(w.newDoc, FilePlus2, onNew, 0),
        item(w.openFile, FolderOpen, onOpenFile, 0),
        item(w.makeCopy, CopyPlus, () => void auto.flush().then(() => onCopy(meta.id)), 0),
        item(w.saveAs, Download, () => setSheet("save"), 1, "ModS"),
        item(w.print, Printer, print, 1, "ModP"),
        item(w.pageSetup, Settings2, () => setSheet("setup"), 2),
        item(w.versions, History, () => setSheet("versions"), 2),
        item(w.asTemplate, LayoutTemplate, () => setAsk({ title: w.asTemplate, label: w.name, value: name, ok: w.save, run: (v) => (store.setTemplates([{ id: newItemId(), title: v, doc: editor.getJSON(), setup }, ...store.get().templates]), onToast(w.templateSaved)) }), 2),
        item(w.details, Info, () => setSheet("details"), 2),
        item(w.toTrash, Trash2, () => void trash(), 3),
      ],
    },
    {
      id: "edit",
      title: w.mEdit,
      items: [
        item(t.edUndo, Undo2, () => c().undo().run(), 0, "ModZ"),
        item(t.edRedo, Redo2, () => c().redo().run(), 0, "ModY"),
        item(w.copyAll, CopyPlus, () => said(copyText(text), t.copied), 1),
        item(w.pastePlain, Scissors, () => void navigator.clipboard?.readText().then((s) => c().insertContent(s.split(/\r?\n/).map((l) => ({ type: "paragraph", content: l ? [{ type: "text", text: l }] : [] }))).run(), () => onToast(w.pasteKeys)), 1, "Mod⇧V"),
        item(w.selectAll, undefined, () => c().selectAll().run(), 1, "ModA"),
        item(w.findReplace, Search, () => setFind({ q: "", replace: true }), 2, "ModH"),
      ],
    },
    {
      id: "view",
      title: w.mView,
      items: [
        ...(phone ? [] : [item(w.paged, SeparatorHorizontal, () => setPrefs({ paged: !prefs.paged }), 0, undefined, prefs.paged), item(w.ruler, undefined, () => setPrefs({ ruler: !prefs.ruler }), 0, undefined, prefs.ruler)]),
        item(w.outline, ListTree, () => setPanel(panel === "outline" ? null : "outline"), 0, undefined, panel === "outline"),
        item(w.commentsPanel, MessageSquareText, () => setPanel(panel === "comments" ? null : "comments"), 0, undefined, panel === "comments"),
        item(w.showMarks, undefined, () => setPrefs({ marks: !prefs.marks }), 0, undefined, prefs.marks),
        item(w.darkPage, undefined, () => setPrefs({ dark: !prefs.dark }), 1, undefined, prefs.dark),
        item(w.readMode, undefined, () => setReading(!reading), 1, undefined, reading),
        item(w.focusMode, undefined, () => setFocus(!focus), 1, undefined, focus),
        item(w.fullScreen, Maximize, () => setFull(!full), 1, "F11", full),
      ],
    },
    {
      id: "insert",
      title: w.mInsert,
      items: [
        item(w.picture, ImagePlus, () => void addPicture(), 0),
        item(w.table, Table, () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), 0),
        item(w.draw, PenLine, () => setDraw({ start: null, edit: false }), 0),
        item(w.link, Link2, () => setAsk(linkAsk(editor, w)), 1, "ModK"),
        ...(heads.length || places.length ? [item(w.linkHeading, ListTree, () => setSheet("marks"), 1)] : []),
        item(w.bookmark, BookmarkIcon, () => setAsk({ title: w.bookmark, label: w.bookmarkLabel, ok: w.add, run: (v) => (c().insertBookmark(v).run(), onToast(w.bookmarkAdded)) }), 1),
        item(w.footnote, Asterisk, footnote, 1, "ModAlt F"),
        item(w.comment, MessageSquarePlus, comment, 1, "ModAlt M"),
        item(w.equation, Radical, () => setMath({ start: "", edit: false }), 2),
        item(w.symbols, Sigma, () => setChars("symbol"), 2),
        item(w.emoji, Smile, () => setChars("emoji"), 2),
        item(w.date, CalendarDays, () => c().insertContent(date({ dateStyle: "long" })).run(), 2),
        item(w.status, CircleDot, status, 2),
        item(w.timeline, Milestone, timeline, 2),
        item(w.signature, Signature, () => setSigning(true), 2),
        item(w.pageBreak, SeparatorHorizontal, () => c().insertPageBreak().run(), 3, "Mod↵"),
        item(w.hr, Minus, () => c().setHorizontalRule().run(), 3),
        item(w.toc, TableOfContents, () => c().insertToc(w.contents).run(), 3),
        item(w.codeBlock, SquareCode, () => c().toggleCodeBlock().run(), 3),
        // Beside a selected picture or label, not in its place.
      ].map((i) => ({ ...i, run: () => (stepPast(), i.run()) })),
    },
    {
      id: "format",
      title: w.mFormat,
      items: [
        item(w.bold, Bold, () => c().toggleBold().run(), 0, "ModB"),
        item(w.italic, Italic, () => c().toggleItalic().run(), 0, "ModI"),
        item(w.underline, Underline, () => c().toggleUnderline().run(), 0, "ModU"),
        item(w.strike, Strikethrough, () => c().toggleStrike().run(), 0, "Mod⇧S"),
        item(w.sup, Superscript, () => c().toggleSuperscript().run(), 0, "Mod."),
        item(w.sub, Subscript, () => c().toggleSubscript().run(), 0, "Mod,"),
        item(w.code, Code, () => c().toggleCode().run(), 0, "ModE"),
        item(w.upper, Type, () => fix("upper"), 1),
        item(w.lower, Type, () => fix("lower"), 1),
        item(w.capital, Type, () => fix("title"), 1),
        item(w.paragraph, UnfoldVertical, () => setSheet("para"), 2),
        item(w.styleUpdate(styleName(styleNow())), RefreshCw, updateStyle, 2),
        ...(setup.styles && Object.keys(setup.styles).length ? [item(w.styleReset, Undo2, () => setSetup({ styles: {} }), 2)] : []),
        item(w.quote, Quote, () => c().toggleBlockquote().run(), 2),
        item(w.dirRtl, PilcrowLeft, () => c().setTextDirection("rtl").run(), 2),
        item(w.dirLtr, PilcrowRight, () => c().setTextDirection("ltr").run(), 2),
        item(w.dirAuto, undefined, () => c().setTextDirection("auto").run(), 2),
        item(w.columns, Columns2, () => setSheet("setup"), 3),
        item(w.clear, Eraser, () => c().unsetAllMarks().clearNodes().run(), 3, "Mod\\"),
      ],
    },
    {
      id: "tools",
      title: w.mTools,
      items: [
        item(w.wordCount, undefined, () => setSheet("count"), 0, "Mod⇧C"),
        ...(canSpeak() ? [item(speaking ? w.readStop : w.readAloud, CirclePlay, () => void readAloud(), 0)] : []),
        item(w.typing, Keyboard, () => setSheet("typing"), 0),
        item(w.spell, SpellCheck, () => (setSpell(!spell), onToast(spell ? w.spellOff : w.spellOn)), 0, undefined, spell),
        item(w.fixes.spaces, undefined, () => fix("spaces"), 1),
        item(w.fixes.tashkeel, undefined, () => fix("tashkeel"), 1),
        item(w.fixes.toHindi, undefined, () => fix("toHindi"), 1),
        item(w.fixes.toArabic, undefined, () => fix("toArabic"), 1),
        item(w.altCheck, ImagePlus, () => onToast(w.altMissing(nakedPictures())), 2),
        ...(phone ? [] : [item(w.shortcuts, Keyboard, () => setSheet("keys"), 2), item(w.searchMenus, Search, () => setSheet("commands"), 2, "Alt /")]),
      ],
    },
  ];

  // The three lists of the toolbar: each choice drawn as it will look.
  const faces = [...FACES.map((f) => ({ family: f.family, name: w.faces[f.id] })), ...deviceFaces().map((f) => ({ family: f, name: f }))];
  if (!faces.some((f) => f.family === face)) faces.push({ family: face, name: face });
  const lists: DocMenu[] = [
    {
      id: "style",
      title: w.styles,
      items: [
        ...(["body", "title", "subtitle", "h1", "h2", "h3", "h4", "h5", "h6", "caption"] as const).map((v) => ({ ...item(styleName(v), undefined, () => setStyle(v)), checked: styleNow() === v, look: STYLE_LOOK[v] })),
        item(w.styleUpdate(styleName(styleNow())), RefreshCw, updateStyle, 1),
      ],
    },
    {
      id: "font",
      title: w.font,
      items: [
        ...faces.map((f, i) => ({ ...item(f.name, undefined, () => setFace(f.family), i < FACES.length ? 0 : 1), checked: f.family === face, look: { fontFamily: `"${f.family}"` }, sample: writesArabic(f.family) ? "نص بالعربية" : undefined })),
        ...(face !== setup.font ? [item(w.fontAll, Type, () => (setSetup({ font: face }), onToast(w.fontAllDone)), 2)] : []),
      ],
    },
    {
      id: "zoom",
      title: w.zoom,
      items: [
        { ...item(w.fitWindow, undefined, () => setPrefs({ scale: FIT })), checked: prefs.scale === FIT },
        { ...item(w.fitWidth, undefined, () => setPrefs({ scale: FILL })), checked: prefs.scale === FILL },
        ...ZOOMS.map((z) => ({ ...item(`${Math.round(z * 100)}%`, undefined, () => setPrefs({ scale: z }), 1), checked: prefs.scale === z })),
      ],
    },
  ];
  keys.current = (e) => {
    if (document.querySelector('[aria-modal="true"]')) return;
    const m = e.ctrlKey || e.metaKey;
    if (m && !e.altKey && e.code === "KeyF") setFind({ q: "", replace: false });
    else if (m && !e.altKey && !e.shiftKey && e.code === "KeyH") setFind({ q: "", replace: true });
    else if (m && !e.altKey && !e.shiftKey && e.code === "KeyS") {
      void auto.flush();
      setSheet("save");
    } else if (m && !e.altKey && !e.shiftKey && e.code === "KeyP") print();
    else if (m && !e.altKey && !e.shiftKey && e.code === "KeyK") setAsk(linkAsk(editor, w));
    else if (m && e.altKey && e.code === "KeyM") comment();
    else if (m && e.altKey && e.code === "KeyF") {
      stepPast();
      footnote();
    }
    else if (e.key === "F11") setFull(!full);
    else if (e.key === "Escape" && full) setFull(false);
    else if (m && e.shiftKey && e.code === "KeyC") setSheet("count");
    else if (m && e.code === "Backslash") c().unsetAllMarks().clearNodes().run();
    else if (e.altKey && e.code === "Slash") setSheet("commands");
    else if (e.key === "Escape" && brush) setBrush(null);
    else if (e.key === "Escape" && focus) setFocus(false);
    else return;
    e.preventDefault();
  };

  const tool = (label: string, Icon: LucideIcon, run: () => void, on?: boolean, off?: boolean, flip?: boolean): ReactNode => (
    <button key={label} type="button" className="w-tool" aria-pressed={on} disabled={off} onClick={run} aria-label={label} title={label}>
      <Icon size={ICON.md} className={flip ? "flip-rtl" : undefined} />
    </button>
  );
  const al = (v: string) => editor.isActive({ textAlign: v });
  const color = editor.getAttributes("textStyle").color as string | undefined;
  const mark = editor.getAttributes("highlight").color as string | undefined;
  // The text takes the focus back, unless what was chosen opened something that wants it.
  const closeMenu = () => {
    setMenu(null);
    if (!phone) setTimeout(() => document.activeElement === document.body && !document.querySelector('[aria-modal="true"]') && !editor.isDestroyed && editor.view.focus(), 60);
  };
  const list = (id: string, label: string, now: string, cls = "", look?: React.CSSProperties) => (
    <button type="button" className={`w-tool dc-list ${cls}`} aria-haspopup="menu" aria-expanded={menu?.id === id} aria-label={`${label}: ${now}`} title={label} onClick={openMenu(id)}>
      <span style={look}>{now}</span>
      <ChevronDown size={ICON.sm} aria-hidden />
    </button>
  );
  const toolbar = (
    <div className="w-tools dc-toolbar" role="toolbar" aria-label={w.tools} onKeyDown={onRovingKey} {...keepFocus}>
      {tool(t.edUndo, Undo2, () => c().undo().run(), undefined, !editor.can().undo(), true)}
      {tool(t.edRedo, Redo2, () => c().redo().run(), undefined, !editor.can().redo(), true)}
      {tool(w.brush, BrushIcon, () => setBrush(brush ? null : takeBrush(editor)), !!brush)}
      {!phone && (
        list("zoom", w.zoom, `${Math.round(zoom * 100)}%`)
      )}
      <i className="w-sep" />
      {list("style", w.styles, styleName(styleNow()), "dc-style")}
      {list("font", w.font, faces.find((f) => f.family === face)?.name ?? face, "dc-face", { fontFamily: `"${face}"` })}
      <i className="w-sep" />
      {tool(w.smaller, Minus, () => setSize([...SIZES].reverse().find((s) => s < fontSize) ?? fontSize - 1))}
      <input
        key={fontSize}
        className="dc-size"
        inputMode="decimal"
        aria-label={w.textSize}
        title={w.textSize}
        defaultValue={Math.round(fontSize * 10) / 10}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          e.stopPropagation();
        }}
        onBlur={(e) => {
          const v = parseFloat(e.target.value);
          if (v && v !== fontSize) setSize(v);
        }}
      />
      {tool(w.bigger, Plus, () => setSize(SIZES.find((s) => s > fontSize) ?? fontSize + 1))}
      <i className="w-sep" />
      {tool(w.bold, Bold, () => c().toggleBold().run(), editor.isActive("bold"))}
      {tool(w.italic, Italic, () => c().toggleItalic().run(), editor.isActive("italic"))}
      {tool(w.underline, Underline, () => c().toggleUnderline().run(), editor.isActive("underline"))}
      <Pop label={w.textColor} icon={<span className="dc-ink" style={{ "--ink": color ?? "currentColor" } as React.CSSProperties}><Baseline size={ICON.md} /></span>}>
        {(close) => <ColorPick value={color ?? null} none={w.autoColor} onPick={(v) => (v ? c().setColor(v).run() : c().unsetColor().run(), close())} />}
      </Pop>
      <Pop label={w.highlight} pressed={!!mark} icon={<span className="dc-ink" style={{ "--ink": mark ?? "transparent" } as React.CSSProperties}><Highlighter size={ICON.md} /></span>}>
        {(close) => <ColorPick value={mark ?? null} none={w.none} onPick={(v) => (v ? c().setHighlight({ color: v }).run() : c().unsetHighlight().run(), close())} />}
      </Pop>
      <i className="w-sep" />
      {tool(w.link, Link2, () => setAsk(linkAsk(editor, w)), editor.isActive("link"))}
      {tool(w.comment, MessageSquarePlus, comment)}
      {tool(w.picture, ImagePlus, () => void addPicture())}
      <Pop label={w.table} icon={<Table size={ICON.md} />}>
        {(close) => <TablePick onPick={(rows, cols) => (c().insertTable({ rows, cols, withHeaderRow: true }).run(), close())} />}
      </Pop>
      <i className="w-sep" />
      <Pop label={w.align} icon={al("center") ? <AlignCenter size={ICON.md} /> : al("justify") ? <AlignJustify size={ICON.md} /> : al("left") ? <AlignLeft size={ICON.md} /> : <AlignRight size={ICON.md} />}>
        {(close) => (
          <div className="dc-row">
            {(
              [
                ["right", w.alignRight, AlignRight],
                ["center", w.alignCenter, AlignCenter],
                ["left", w.alignLeft, AlignLeft],
                ["justify", w.justify, AlignJustify],
              ] as const
            ).map(([v, label, Icon]) => tool(label, Icon, () => (c().setTextAlign(v).run(), close()), al(v)))}
          </div>
        )}
      </Pop>
      <Pop label={w.spacing} icon={<UnfoldVertical size={ICON.md} />}>
        {(close) => (
          <div className="dc-stack">
            {[1, 1.15, 1.5, 2].map((v) => (
              <button key={v} type="button" className="more-item" onClick={() => (c().setBlock({ lineHeight: v }).run(), close())}>
                <span className="more-label">{v}</span>
              </button>
            ))}
            <button type="button" className="more-item" onClick={() => (close(), setSheet("para"))}>
              <span className="more-label">{w.paragraph}…</span>
            </button>
          </div>
        )}
      </Pop>
      {tool(w.todo, ListChecks, () => c().toggleTaskList().run(), editor.isActive("taskList"))}
      {tool(w.bullets, List, () => c().toggleBulletList().run(), editor.isActive("bulletList"))}
      {tool(w.numbers, ListOrdered, () => c().toggleOrderedList().run(), editor.isActive("orderedList"))}
      <Pop label={w.listMarks} icon={<ListTree size={ICON.md} />}>
        {(close) => (
          <div className="dc-marks">
            {LIST_MARKS.map(([v, kind, show]) => (
              <button key={String(v)} type="button" className="btn btn-sm btn-ghost" dir="auto" onClick={() => (editor.isActive(kind) ? c().setListMark(v).run() : c()[kind === "bulletList" ? "toggleBulletList" : "toggleOrderedList"]().setListMark(v).run(), close())}>
                {show}
              </button>
            ))}
            {editor.isActive("orderedList") && (
              <label className="dc-custom">
                {w.startAt}
                <input type="number" className="num-input" min={1} defaultValue={editor.getAttributes("orderedList").start ?? 1} onChange={(e) => editor.commands.updateAttributes("orderedList", { start: Math.max(1, Number(e.target.value) || 1) })} />
              </label>
            )}
          </div>
        )}
      </Pop>
      {tool(w.outdent, IndentDecrease, () => void (c().liftListItem("taskItem").run() || c().liftListItem("listItem").run() || c().indentBlock(-1).run()), undefined, undefined, true)}
      {tool(w.indent, IndentIncrease, () => void (c().sinkListItem("taskItem").run() || c().sinkListItem("listItem").run() || c().indentBlock(1).run()), undefined, undefined, true)}
      {tool(w.clear, Eraser, () => c().unsetAllMarks().clearNodes().run())}
    </div>
  );
  const tableBar = inTable && (
    <div className="w-tools dc-tablebar" role="toolbar" aria-label={w.table} onKeyDown={onRovingKey} {...keepFocus}>
      {(
        [
          [w.rowBefore, () => c().addRowBefore().run()],
          [w.rowAfter, () => c().addRowAfter().run()],
          [w.colBefore, () => c().addColumnBefore().run()],
          [w.colAfter, () => c().addColumnAfter().run()],
          [w.merge, () => c().mergeCells().run(), !editor.can().mergeCells()],
          [w.split, () => c().splitCell().run(), !editor.can().splitCell()],
          [w.headRow, () => c().toggleHeaderRow().run()],
          [w.sortUp, () => !sortTable(editor, false) && onToast(w.sortMerged)],
          [w.sortDown, () => !sortTable(editor, true) && onToast(w.sortMerged)],
          [w.evenCols, () => evenColumns(editor)],
          [w.rowDelete, () => c().deleteRow().run()],
          [w.colDelete, () => c().deleteColumn().run()],
          [w.tableDelete, () => c().deleteTable().run()],
        ] as [string, () => void, boolean?][]
      ).map(([label, run, off]) => (
        <button key={label} type="button" className="w-tool w-tool-text" disabled={off} onClick={run}>
          {label}
        </button>
      ))}
      <Pop label={w.cellFill} icon={<Palette size={ICON.md} />}>
        {(close) => <ColorPick value={null} none={w.none} onPick={(v) => (c().setCellAttribute("fill", v).run(), close())} />}
      </Pop>
    </div>
  );
  const bars = !reading && !meta.trashed && (
    <div className="dc-bars">
      {pictureAt(editor) ? <PictureBar editor={editor} onAsk={setAsk} onToast={onToast} onEditInk={(d) => setDraw({ start: d, edit: true })} /> : objectAt(editor) ? <ObjectBar editor={editor} onAsk={setAsk} onToast={onToast} onEquation={(start) => setMath({ start, edit: true })} /> : toolbar}
      {tableBar}
      {stepAt(editor) && (
        <div className="w-tools dc-tablebar" role="toolbar" aria-label={w.timeline} onKeyDown={onRovingKey} {...keepFocus}>
          <button type="button" className="w-tool w-tool-text" onClick={() => c().addStep().run()}>
            {w.stepAdd}
          </button>
          <button type="button" className="w-tool w-tool-text" onClick={() => c().removeStep().run()}>
            {w.stepRemove}
          </button>
        </div>
      )}
    </div>
  );
  const panelBody = panel === "outline" ? <Outline editor={editor} onGo={() => phone && setPanel(null)} /> : panel === "comments" ? <Comments editor={editor} comments={comments} onSet={setComments} onGo={() => phone && setPanel(null)} onEdit={(x) => setAsk({ title: w.commentEdit, label: w.commentLabel, value: x.text, ok: w.save, run: (v) => setComments(side.current.comments.map((y) => (y.id === x.id ? { ...y, text: v } : y))) })} /> : null;
  const box = pageBox(setup);
  const sheetStyle: Record<string, string | number> = {
    "--doc-font": `"${setup.font}", "IBM Plex Sans Arabic", sans-serif`,
    "--doc-size": `${setup.sizePt}pt`,
    "--doc-lh": setup.lineHeight,
    ...(setup.color && !prefs.dark ? { "--doc-paper": setup.color } : {}),
    ...(paged ? { "--pw": `${box.w}px`, "--pt": `${box.top}px`, "--pr": `${box.right}px`, "--pb": `${box.bottom}px`, "--pl": `${box.left}px`, zoom } : phone ? {} : { zoom }),
  };
  const open = menu && [...menus, ...lists].find((m) => m.id === menu.id);
  const block = editor.getAttributes(editor.isActive("heading") ? "heading" : "paragraph");
  const numField = (label: string, key: string, step = 1) => (
    <label className="dc-num">
      {label}
      <input type="number" className="num-input" min={0} max={200} step={step} defaultValue={block[key] ?? ""} placeholder="0" onChange={(e) => editor.commands.setBlock({ [key]: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })} />
    </label>
  );

  return (
    <section className="dc-editor" data-dark={prefs.dark || undefined} data-marks={prefs.marks || undefined} data-paged={paged || undefined} data-focus={focus || undefined} aria-label={name}>
      <header className="dc-head">
        <button type="button" className="icon-btn" onClick={() => void close()} aria-label={w.back} title={w.back}>
          <ArrowRight size={ICON.md} className="nt-back" />
        </button>
        <div className="dc-titles">
          <div className="dc-titlerow">
            <input
              className="dc-title"
              dir={title ? "auto" : undefined}
              value={title}
              placeholder={w.untitled}
              aria-label={w.docName}
              onChange={(e) => {
                setTitle(e.target.value);
                keepSide({ title: e.target.value });
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), editor.view.focus())}
            />
            <button type="button" className="icon-btn icon-btn-sm" aria-pressed={!!meta.starred} onClick={() => change({ starred: !meta.starred })} aria-label={meta.starred ? w.unstar : w.star} title={meta.starred ? w.unstar : w.star}>
              <Star size={ICON.sm} className={meta.starred ? "dc-starred" : undefined} />
            </button>
            <span className="w-state" role="status">
              {meta.trashed ? w.inTrash : auto.state === "saved" ? (stored.current ? w.savedHere : "") : w.saving}
            </span>
          </div>
          {!phone && (
            <nav className="dc-menus" aria-label={w.menus} onKeyDown={onRovingKey}>
              {menus.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={menu?.id === m.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={openMenu(m.id)}
                >
                  {m.title}
                </button>
              ))}
            </nav>
          )}
        </div>
        {meta.trashed ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => (change({ trashed: undefined }), onClose())}>
            {w.restore}
          </button>
        ) : (
          <>
            {full && (
              <button type="button" className="icon-btn" onClick={() => setFull(false)} aria-label={w.fullScreenOff} title={w.fullScreenOff}>
                <Minimize size={ICON.md} />
              </button>
            )}
            {!phone && (
              <button type="button" className="icon-btn" aria-pressed={panel === "outline"} onClick={() => setPanel(panel === "outline" ? null : "outline")} aria-label={w.outline} title={w.outline}>
                <ListTree size={ICON.md} />
              </button>
            )}
            {!phone && (
              <button type="button" className="icon-btn" aria-pressed={panel === "comments"} onClick={() => setPanel(panel === "comments" ? null : "comments")} aria-label={w.commentsPanel} title={w.commentsPanel}>
                <MessageSquareText size={ICON.md} />
              </button>
            )}
            <button type="button" className={phone ? "icon-btn" : "btn btn-sm btn-primary"} onClick={() => setSheet("save")} aria-label={w.saveAs} title={w.saveAs}>
              <Download size={phone ? ICON.md : ICON.sm} />
              {!phone && w.save}
            </button>
            {phone && (
              <button type="button" className="icon-btn" onClick={() => setSheet("commands")} aria-label={w.menus} title={w.menus}>
                <EllipsisVertical size={ICON.md} />
              </button>
            )}
          </>
        )}
      </header>
      {!phone && !focus && bars}
      {find && <FindBar key={String(find.replace)} editor={editor} start={find.q} replace={find.replace} onClose={() => (setFind(null), editor.commands.focus())} onToast={onToast} />}
      <div className="dc-mid">
        {!phone && panel === "outline" && (
          <aside className="dc-side">
            <div className="dc-sidehead">
              <h2>{w.outline}</h2>
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => setPanel(null)} aria-label={t.close} title={t.close}>
                <X size={ICON.sm} />
              </button>
            </div>
            {panelBody}
          </aside>
        )}
        <div
          className="dc-desk-scroll"
          ref={desk}
          data-brush={brush ? "" : undefined}
          onMouseUp={() => {
            if (!brush) return;
            setTimeout(() => {
              paintBrush(editor, brush);
              setBrush(null);
            });
          }}
        >
          {paged && prefs.ruler && !focus && <Ruler setup={setup} zoom={zoom} onMargins={(l, r) => setSetup({ margins: [setup.margins[0], r, setup.margins[2], l] })} />}
          {setup.styles && <style>{stylesCss(setup.styles, ".dc-sheet .rt")}</style>}
          <div className="dc-sheet" style={sheetStyle as React.CSSProperties}>
            {paged && setup.header && (
              <div className="dc-header" dir="auto">
                {setup.header}
              </div>
            )}
            <EditorContent editor={editor} />
            {paged && !(setup.skipFirst && pages === 1) && (
              <div className="dc-lastfoot">
                {setup.footer && <span dir="auto">{setup.footer}</span>}
                {setup.numbers !== "none" && <span>{pages}</span>}
              </div>
            )}
          </div>
        </div>
        {!phone && panel === "comments" && (
          <aside className="dc-side">
            <div className="dc-sidehead">
              <h2>{w.commentsPanel}</h2>
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => setPanel(null)} aria-label={t.close} title={t.close}>
                <X size={ICON.sm} />
              </button>
            </div>
            {panelBody}
          </aside>
        )}
        {(prefs.live || goal > 0 || (paged && pages > 1)) && (
          <button type="button" className="dc-chip" onClick={() => setSheet("count")}>
            {goal > 0 && <i style={{ transform: `scaleX(${Math.min(1, counts.words / goal)})` }} />}
            <span>
              {goal > 0 ? w.goalOf(counts.words, goal) : prefs.live ? w.words(counts.words) : ""}
              {paged && `${prefs.live || goal ? " · " : ""}${w.pageCount(pages)}`}
            </span>
          </button>
        )}
        {speaking && (
          <button type="button" className="btn btn-sm dc-stop" onClick={() => void readAloud()}>
            <X size={ICON.sm} />
            {w.readStop}
          </button>
        )}
      </div>
      <LinkBar editor={editor} onAsk={setAsk} />
      {phone && !focus && bars}
      {focus && (
        <button type="button" className="icon-btn dc-unfocus" onClick={() => setFocus(false)} aria-label={w.focusOff} title={w.focusOff}>
          <X size={ICON.md} />
        </button>
      )}

      {open && menu && <MoreMenu items={open.items} at={phone ? null : menu} sheet={phone} title={phone ? open.title : undefined} label={open.title} onClose={closeMenu} />}
      <ExportSheet show={sheet === "save"} title={name} fallback={w.untitled} html={html} setup={setup} comments={comments.filter((x) => !x.done)} onClose={() => setSheet(null)} onToast={onToast} />
      <SetupSheet show={sheet === "setup"} setup={setup} onSet={setSetup} onClose={() => setSheet(null)} />
      <VersionsSheet show={sheet === "versions"} load={() => store.body(meta.id).then((b) => b?.versions ?? [])} onClose={() => setSheet(null)} onPick={(v: { doc: Rich }) => (editor.commands.setContent(v.doc, { emitUpdate: true }), setSheet(null), onToast(w.versionBack))} />
      <CountSheet show={sheet === "count"} all={counts} part={editor.state.selection.empty ? "" : editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, " ")} pages={paged ? pages : 0} goal={goal} live={prefs.live} onGoal={(n) => (setGoalState(n), keepSide({ goal: n }))} onLive={(live) => setPrefs({ live })} onClose={() => setSheet(null)} />
      <CommandSheet show={sheet === "commands"} menus={menus} onClose={() => setSheet(null)} />
      <TypingSheet
        show={sheet === "typing"}
        mine={mine}
        auto={prefs.auto}
        quotes={prefs.quotes}
        onAuto={(on) => setPrefs({ auto: on })}
        onQuotes={(on) => setPrefs({ quotes: on })}
        onMine={(s) => {
          setMineState(s);
          try {
            localStorage.setItem("waraq.docSwaps", JSON.stringify(s));
          } catch {
            /* not remembered */
          }
        }}
        onClose={() => setSheet(null)}
      />
      <WSheet show={sheet === "details"} title={w.details} onClose={() => setSheet(null)}>
        <dl className="dc-count">
          {(
            [
              [w.docName, name],
              [w.created, new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(meta.created)],
              [w.changed, new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(meta.updated)],
              [w.countWords, String(counts.words)],
              [w.paperSize, w.sizes[setup.size]],
            ] as [string, string][]
          ).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd dir="auto">{v}</dd>
            </div>
          ))}
        </dl>
      </WSheet>
      <WSheet show={sheet === "marks"} title={w.linkHeading} onClose={() => setSheet(null)}>
        <div className="dc-outline">
          {[...places.map((p) => ({ pos: p.pos, text: p.name, mark: true })), ...heads.map((h) => ({ pos: h.pos, text: h.text, mark: false }))].map((h) => (
            <button key={h.pos} type="button" dir="auto" onClick={() => (setSheet(null), editor.state.selection.empty ? c().insertContent({ type: "text", text: h.text, marks: [{ type: "link", attrs: { href: `#${encodeURIComponent(h.text)}` } }] }).run() : c().setLink({ href: `#${encodeURIComponent(h.text)}` }).run())}>
              {h.mark && <BookmarkIcon size={ICON.sm} aria-label={w.bookmark} />}
              {h.text}
            </button>
          ))}
        </div>
      </WSheet>
      <WSheet show={sheet === "para"} title={w.paragraph} onClose={() => setSheet(null)}>
        {sheet === "para" && (
          <>
            <div className="dc-nums">
              {numField(w.spaceBefore, "spaceBefore")}
              {numField(w.spaceAfter, "spaceAfter")}
              {numField(w.spacing, "lineHeight", 0.1)}
              {numField(w.firstLine, "firstLine", 0.5)}
              <label className="dc-num">
                {w.letterSpacing}
                <input type="number" className="num-input" min={0} max={20} step={0.5} placeholder="0" onChange={(e) => editor.chain().setMark("textStyle", { spacing: Number(e.target.value) ? `${Number(e.target.value)}pt` : null }).run()} />
              </label>
            </div>
            <label className="check">
              <input type="checkbox" defaultChecked={!!block.boxed} onChange={(e) => editor.commands.setBlock({ boxed: e.target.checked })} />
              {w.boxed}
            </label>
            <span className="field-label">{w.shade}</span>
            <ColorPick value={(block.shade as string | null) ?? null} none={w.none} onPick={(shade) => editor.commands.setBlock({ shade })} />
            <div className="w-actions">
              <button type="button" className="btn btn-ghost" onClick={() => (editor.commands.setBlock({ spaceBefore: null, spaceAfter: null, lineHeight: null, firstLine: null, shade: null, boxed: false }), setSheet(null))}>
                {w.reset}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setSheet(null)}>
                {w.done}
              </button>
            </div>
          </>
        )}
      </WSheet>
      <CharSheet kind={chars} onClose={() => setChars(null)} onPick={(x) => (setChars(null), c().insertContent(x).run())} />
      <Presence show={sheet === "keys"} modal>
        <ShortcutsDialog
          onClose={() => setSheet(null)}
          sections={[
            ...menus.map((m) => ({ title: m.title, rows: m.items.filter((i) => i.keys).map((i) => [[i.keys!], i.label] as [string[], string]) })).filter((s) => s.rows.length),
            { title: w.styles, rows: [[[`${mod}Alt 1…6`], w.heading("1–6")], [[`${mod}⇧ 7`], w.numbers], [[`${mod}⇧ 8`], w.bullets], [[`${mod}⇧ 9`], w.todo], [[`${mod}⇧ L`, `${mod}⇧ E`, `${mod}⇧ R`, `${mod}⇧ J`], w.align], [["Tab", "⇧ Tab"], w.indent]] as [string[], string][] },
          ]}
        />
      </Presence>
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      <EquationSheet start={math?.start ?? null} onClose={() => setMath(null)} onDone={(src) => (math?.edit ? c().updateAttributes("equation", { src }).run() : c().insertEquation(src).run(), setMath(null))} />
      <Presence show={signing} modal>
        {signing && (
          <Suspense fallback={null}>
            <SignaturePad
              kind="signature"
              onCancel={() => setSigning(false)}
              onUse={(s) => {
                setSigning(false);
                void blobUrl(new Blob([s.bytes as BlobPart], { type: "image/png" })).then((src) => c().insertContent([{ type: "image", attrs: { src, alt: w.signature, pct: 30 } }, { type: "paragraph" }]).run());
              }}
            />
          </Suspense>
        )}
      </Presence>
      {draw && (
        <Suspense fallback={null}>
          <DrawSheet
            start={draw.start}
            onClose={() => setDraw(null)}
            onDone={(d, src) => {
              setDraw(null);
              const attrs = { src, ink: JSON.stringify(d) };
              if (draw.edit && editor.isActive("image") && readInk(editor.getAttributes("image").ink)) editor.chain().updateAttributes("image", attrs).run();
              else c().insertContent([{ type: "image", attrs }, { type: "paragraph" }]).run();
            }}
          />
        </Suspense>
      )}
    </section>
  );
}
