import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import {
  Archive, ArrowDownUp, Bell, Camera, CheckCheck, ChevronUp, CopyPlus, DatabaseBackup, EllipsisVertical, EyeOff, FileInput, Folder as FolderIcon, FolderPlus, Image as ImageIcon, KeyRound, LayoutGrid, LayoutTemplate,
  ListChecks, Lock, Mic, PenLine, Pin, Plus, Rows3, ScanLine, Search, StickyNote, Trash2, Undo2, X, Palette, Type, ArrowRight, Download, Paperclip,
} from "lucide-react";
import { saveOutput } from "../convert/native";
import { useLang, useT } from "../i18n";
import { isAndroid } from "../platform";
import { loadSaveFolder, loadToolOpts, saveToolOpts } from "../prefs";
import MoreMenu, { type MoreItem } from "../reader/MoreMenu";
import { BACK_SCREEN, useBack } from "../shell/back";
import { DOC_OPEN } from "../shell/events";
import { ICON } from "../shell/icons";
import { ago, dateFormat, shortDate } from "../shell/time";
import { foldText } from "../text/fold";
import { haptic } from "../ui/haptic";
import { useSecureScreen } from "../ui/secureScreen";
import { EMPTY, type Rich } from "../write/engine";
import { DEFAULT_SETUP } from "../write/export";
import "../write/fonts";
import "../write/write.css";
import "./notes.css";
import { NARROW_TABLET_MAX } from "../ui/breakpoints";
import { isPicking, pickBlobs } from "../write/media";
import { ExportSheet, type Toast } from "../write/parts";
import { useW } from "../write/strings";
import WSheet, { AskSheet, type Ask } from "../write/WSheet";
import NoteEditor, { type Start } from "./NoteEditor";
import * as N from "./notes";
import { ColorRow, FoldersSheet, newFolder, TemplatesSheet, VaultDoor } from "./NoteSheets";
import { useNotes } from "./store";
import TasksTab from "./TasksTab";
import { richFromHtml, templateDoc } from "./templates";

type View = { sort: N.SortBy; reverse: boolean; list: boolean };
const VIEW: View = { sort: "updated", reverse: false, list: false };
type Open = { meta: N.NoteMeta; doc: Rich; isNew: boolean; start: Start; query: string; n: number };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 400 : window.innerWidth));
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Words that match the search, marked inside `text`. */
function Marked({ text, query }: { text: string; query: string }) {
  const words = query.trim().split(/\s+/).map(foldText).filter(Boolean);
  if (!words.length) return <>{text}</>;
  return (
    <>
      {text.split(/(\s+)/).map((part, i) => (part.trim() && words.some((q) => foldText(part).includes(q)) ? <mark key={i}>{part}</mark> : part))}
    </>
  );
}

export default function NotesScreen({ onToast, openId, onOpened, onToDocs }: { onToast: Toast; /** A note to open at once (its notification was tapped). */ openId: string | null; onOpened(): void; onToDocs(title: string, doc: Rich): void }) {
  const t = useT();
  const w = useW();
  const { lang } = useLang();
  const [s, store] = useNotes();
  const [box, width] = useWidth();
  const [tab, setTab] = useState<"notes" | "tasks">("notes");
  const [view, setViewState] = useState(() => loadToolOpts("notesView", VIEW as View & Record<string, unknown>) as View);
  const setView = (v: Partial<View>) => {
    const next = { ...view, ...v };
    setViewState(next);
    saveToolOpts("notesView", next);
  };
  const [filter, setFilter] = useState<N.Filter>(N.NO_FILTER);
  const [searching, setSearching] = useState(false);
  const [vault, setVault] = useState(false);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const { beside, listWidth, cols } = N.panes(width, !!open, view.list);
  const [menu, setMenu] = useState<"more" | "sort" | "new" | "move" | null>(null);
  const [context, setContext] = useState<{ id: string; x: number; y: number } | null>(null);
  const [sheet, setSheet] = useState<"folders" | "templates" | "password" | "colors" | "save" | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const flush = useRef<(() => Promise<void>) | null>(null);
  const seq = useRef(0);
  const searchBox = useRef<HTMLInputElement>(null);
  const toast = useRef(onToast);
  toast.current = onToast;

  useEffect(() => {
    store.onError = () => toast.current(w.saveError, undefined, "error");
    void store.load();
  }, [store, w]);

  const unlocked = vault && !!s.hidden;
  useSecureScreen(vault);
  // The hidden notes lock themselves when they are left or the app goes to the back.
  const lock = useCallback(async () => {
    await flush.current?.();
    store.lock();
    setOpen((o) => (o?.meta.sealed ? null : o));
  }, [store]);
  useEffect(() => {
    if (!vault) return;
    const onHide = () => document.visibilityState === "hidden" && !isPicking() && void lock();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void lock();
    };
  }, [vault, lock]);

  const shown = useMemo(() => {
    const list = vault ? (s.hidden ?? []).filter((n) => !filter.query.trim() || N.filterNotes([{ ...n, sealed: undefined }], { ...N.NO_FILTER, query: filter.query }).length) : N.filterNotes(s.notes, filter);
    if (filter.shelf === "reminders" && !vault) return [...list].sort((a, b) => a.remind!.at - b.remind!.at);
    return N.sortNotes(list, view.sort, view.reverse);
  }, [s.notes, s.hidden, vault, filter, view.sort, view.reverse]);
  const pinned = filter.shelf === "notes" ? shown.filter((n) => n.pinned) : [];
  const rest = pinned.length ? shown.filter((n) => !n.pinned) : shown;
  const tags = useMemo(() => N.allTags(s.notes), [s.notes]);

  // What the list knows of the open note, which the note beside it follows.
  const here = open ? (s.notes.find((n) => n.id === open.meta.id && !n.sealed) ?? s.hidden?.find((n) => n.id === open.meta.id)) : undefined;
  const listed = useRef(0);
  useEffect(() => {
    if (!open) return;
    if (here) listed.current = open.n;
    // Deleted for good from the list: the note on screen goes with it.
    else if (listed.current === open.n) setOpen(null);
  }, [open, here]);

  // A tablet or a small laptop gives the sidebar's room to an open note, as the reader does.
  const roomy = !open || window.innerWidth > NARROW_TABLET_MAX + 376;
  useEffect(() => {
    if (roomy) return;
    const say = (on: boolean) => void window.dispatchEvent(new CustomEvent(DOC_OPEN, { detail: on }));
    say(true);
    return () => say(false);
  }, [roomy]);

  // The list goes from many columns to one and back: the note that was open stays in sight.
  const list = useRef<HTMLDivElement>(null);
  const lastOpen = useRef<string | null>(null);
  const split = beside && !!open;
  useEffect(() => {
    const id = open?.meta.id ?? lastOpen.current;
    lastOpen.current = open?.meta.id ?? null;
    if (!beside || !id) return;
    const card = list.current?.querySelector(`[data-note="${id}"]`);
    const body = card?.closest(".nt-body");
    if (!card || !body) return;
    // By hand: scrollIntoView would move the whole app as well.
    const [c, b] = [card.getBoundingClientRect(), body.getBoundingClientRect()];
    if (c.top < b.top || c.bottom > b.bottom - 96) body.scrollTop += c.top - b.top - Math.max(0, (b.height - c.height) / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [split]);

  // ---- opening ----
  const leaveOpen = async () => {
    await flush.current?.();
    flush.current = null;
  };
  const openNote = async (meta: N.NoteMeta, query = "") => {
    if (open?.meta.id === meta.id) return;
    await leaveOpen();
    const body = await store.body(meta.id).catch(() => null);
    if (!body) return onToast(w.noteUnreadable, undefined, "error");
    setOpen({ meta, doc: body.doc, isNew: false, start: null, query, n: ++seq.current });
  };
  const look = () => {
    const l = loadToolOpts("noteLook", N.DEFAULT_LOOK as N.Look & Record<string, unknown>) as N.Look;
    return { ...l, color: N.COLORS.includes(l.color) ? l.color : "plain", paper: N.PAPERS.includes(l.paper) ? l.paper : "none", font: N.FONTS.includes(l.font) ? l.font : "sans" } as N.Look;
  };
  const create = async (start: Start = null, doc: Rich = EMPTY, title = "") => {
    await leaveOpen();
    setTab("notes");
    const { meta } = store.create(look(), filter.folder && filter.folder !== "none" ? filter.folder : null);
    setOpen({ meta: { ...meta, title, ...(vault && s.hidden ? { sealed: true } : {}) }, doc, isNew: true, start, query: "", n: ++seq.current });
  };
  useEffect(() => {
    if (!openId || !s.ready) return;
    const n = s.notes.find((x) => x.id === openId && !x.trashed);
    onOpened();
    if (n) void openNote(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, s.ready]);

  // ---- actions on notes ----
  const ids = picked ? [...picked] : [];
  const unpick = () => setPicked(null);
  const toTrash = async (list: string[]) => {
    if (open && list.includes(open.meta.id)) {
      await leaveOpen();
      setOpen(null);
    }
    // Hidden notes have no trash of their own: after a question they go for good.
    if (vault) return forever(list), unpick();
    void store.patch(list, { trashed: Date.now() });
    haptic();
    onToast(w.movedToTrash(list.length), () => void store.patch(list, { trashed: undefined }));
    unpick();
  };
  const forever = (list: string[]) =>
    setAsk({ title: w.deleteForever, label: w.deleteForeverSub(list.length), ok: w.deleteForever, value: "", empty: true, run: () => void store.remove(list).then(() => onToast(w.deleted(list.length))) });
  const toggle = (id: string) =>
    setPicked((p) => {
      const next = new Set(p ?? []);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const importFiles = async () => {
    const files = await pickBlobs(".txt,.md,.markdown,.docx,.html,.htm,.odt,.rtf,text/plain,text/markdown", { multiple: true });
    let added = 0;
    for (const f of files) {
      try {
        const [{ fmtOf }, { toHtml }] = await Promise.all([import("../convert/formats"), import("../convert/toHtml")]);
        const fmt = fmtOf(f.name);
        if (!fmt) throw new Error("type");
        const out = await toHtml(new Uint8Array(await f.arrayBuffer()), fmt);
        const { meta } = store.create(look(), null);
        await store.save({ ...meta, title: out.title || f.name.replace(/\.[^.]+$/, "") }, richFromHtml(out.body));
        added++;
      } catch {
        onToast(w.importFailed(f.name), undefined, "error");
      }
    }
    if (added) onToast(w.imported(added));
  };
  const backup = async () => {
    try {
      const name = `${w.backupName} ${N.dayOf(Date.now())}.waraq.json`;
      const saved = await saveOutput(new TextEncoder().encode(await store.backup()), name, loadSaveFolder() ?? "", "application/json");
      onToast(w.savedTo(saved.label ?? saved.name), undefined, "success");
    } catch {
      onToast(t.saveFailed, undefined, "error");
    }
  };
  const restore = async () => {
    const [f] = await pickBlobs(".json,application/json");
    if (!f) return;
    await store.restore(await f.text()).then((n) => onToast(w.backupBack(n), undefined, "success"), () => onToast(w.backupBad, undefined, "error"));
  };

  const exportHtml = async () => {
    const parts: string[] = [];
    const { Node: PMNode, DOMSerializer } = await import("@tiptap/pm/model");
    const { richSchema } = await import("../write/engine");
    const schema = richSchema();
    for (const n of shown.filter((x) => picked?.has(x.id))) {
      const body = await store.body(n.id);
      if (!body) continue;
      const d = document.createElement("div");
      if (n.title.trim()) d.append(Object.assign(document.createElement("h1"), { textContent: n.title }));
      d.append(DOMSerializer.fromSchema(schema).serializeFragment(PMNode.fromJSON(schema, body.doc).content));
      parts.push(d.innerHTML);
    }
    return parts.join("<hr>");
  };

  // ---- keys and back ----
  const keys = useRef<(e: globalThis.KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (document.querySelector('[aria-modal="true"]')) return;
    const inNote = !!(e.target as HTMLElement).closest?.(".nt-editor");
    const inList = !open || (beside && !inNote);
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
    if (mod && e.code === "KeyN") void create();
    else if (mod && e.code === "KeyF" && inList) {
      setSearching(true);
      setTimeout(() => searchBox.current?.focus());
    } else if (mod && e.code === "KeyA" && picked && inList) setPicked(new Set(shown.map((n) => n.id)));
    else if (e.key === "Escape" && inList && picked) unpick();
    else if (e.key === "Escape" && inList && searching) endSearch();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => !e.defaultPrevented && keys.current(e);
    // Before the note's own keys: its Ctrl+F is only for when the cursor is in it.
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  const endSearch = () => {
    setSearching(false);
    setFilter({ ...filter, query: "", has: null, color: null });
  };
  const place = vault || filter.shelf !== "notes";
  useBack((!open || beside) && (!!picked || searching || place), () => (picked ? unpick() : searching ? endSearch() : (setVault(false), setFilter(N.NO_FILTER))), BACK_SCREEN);

  // Arrow keys walk the cards as they lie on the screen.
  const onGridKey = (e: KeyboardEvent<HTMLElement>) => {
    const step: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const go = step[e.key];
    const from = (document.activeElement as HTMLElement | null)?.closest(".nt-card");
    if (!go || !from) return;
    const a = from.getBoundingClientRect();
    let best: { el: HTMLElement; d: number } | null = null;
    for (const el of e.currentTarget.querySelectorAll<HTMLElement>(".nt-card")) {
      if (el === from) continue;
      const b = el.getBoundingClientRect();
      const along = go[0] ? (b.left - a.left) * go[0] : (b.top - a.top) * go[1];
      const across = go[0] ? Math.abs(b.top - a.top) : Math.abs(b.left - a.left);
      if (along < 4) continue;
      const d = along + across * 3;
      if (!best || d < best.d) best = { el, d };
    }
    if (!best) return;
    e.preventDefault();
    best.el.querySelector<HTMLElement>(".nt-open")?.focus();
  };

  // ---- cards ----
  const now = Date.now();
  const when = (at: number) => {
    const a = ago(at, now);
    return a.unit === "date" ? shortDate(at, now, t.locale) : a.unit === "d" && a.n === 1 ? w.yesterday : a.unit === "now" ? w.justNow : dateFormat(t.locale, a.unit === "d" ? { weekday: "long" } : { hour: "2-digit", minute: "2-digit" }).format(at);
  };
  const press = useRef<{ id: string; timer: number; x: number; y: number; long: boolean } | null>(null);
  const card = (n: N.NoteMeta) => {
    const on = !!picked?.has(n.id);
    const folder = s.folders.find((f) => f.id === n.folder);
    const body = N.excerpt(n, filter.query);
    const missed = n.remind && !n.remind.repeat && n.remind.at < now;
    return (
      <article
        key={n.id}
        className="nt-card"
        data-note={n.id}
        data-color={n.color}
        data-on={on ? "" : undefined}
        data-open={beside && open?.meta.id === n.id ? "" : undefined}
        onContextMenu={(e: MouseEvent) => {
          e.preventDefault();
          const p = press.current;
          if (p?.long || picked) return;
          // A mouse (also one on a tablet) gets the menu. A finger held down selects, whichever clock rings first.
          if (!p) return setContext({ id: n.id, x: e.clientX, y: e.clientY });
          clearTimeout(p.timer);
          p.long = true;
          haptic(15);
          toggle(n.id);
        }}
        onPointerDown={(e) => {
          press.current = null;
          if (e.pointerType === "mouse") return;
          const p = { id: n.id, x: e.clientX, y: e.clientY, long: false, timer: 0 };
          p.timer = window.setTimeout(() => {
            p.long = true;
            haptic(15);
            if (!picked) toggle(n.id);
          }, 450);
          press.current = p;
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) clearTimeout(p.timer);
        }}
        onPointerUp={() => clearTimeout(press.current?.timer)}
        onPointerCancel={() => clearTimeout(press.current?.timer)}
      >
        <button
          type="button"
          className="nt-open"
          aria-label={n.title || body.split("\n")[0] || w.note}
          aria-pressed={picked ? on : undefined}
          onClick={(e) => {
            if (press.current?.long) {
              press.current = null;
              return;
            }
            if (picked || ((e.ctrlKey || e.metaKey) && !vault)) toggle(n.id);
            else void openNote(n, filter.query);
          }}
        />
        {n.thumb && <img src={n.thumb} alt="" loading="lazy" draggable={false} />}
        <div className="nt-card-body">
          {n.title.trim() && (
            <h3 dir="auto">
              <Marked text={n.title} query={filter.query} />
            </h3>
          )}
          {!!n.todos?.length && !filter.query && (
            <ul className="nt-card-todos">
              {n.todos.map((x, i) => (
                <li key={i} data-done={x.done ? "" : undefined}>
                  <input
                    type="checkbox"
                    className="nt-check"
                    checked={x.done}
                    disabled={!!picked || !!n.trashed || open?.meta.id === n.id}
                    aria-label={x.text || w.todo}
                    onChange={async () => {
                      const b = await store.body(n.id);
                      if (b) void store.save(n, N.tickTask(b.doc, i), { version: false });
                    }}
                  />
                  <span dir="auto">{x.text}</span>
                </li>
              ))}
            </ul>
          )}
          {body && (
            <p dir="auto">
              <Marked text={body} query={filter.query} />
            </p>
          )}
          <footer>
            <time>{when(view.sort === "created" ? n.created : n.updated)}</time>
            {n.pinned && <Pin size={13} aria-label={w.pinned} />}
            {n.tasks[1] > 0 && (
              <span>
                <ListChecks size={13} aria-hidden /> <bdi dir="ltr">{`${n.tasks[0]}/${n.tasks[1]}`}</bdi>
              </span>
            )}
            {n.audio && <Mic size={13} aria-label={w.hasAudio} />}
            {n.files && <Paperclip size={13} aria-label={w.hasFile} />}
            {n.remind && (
              <span data-missed={missed ? "" : undefined}>
                <Bell size={13} aria-label={missed ? w.reminderMissed : w.reminder} />
                {filter.shelf === "reminders" && ` ${new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(n.remind.repeat ? N.nextTime(n.remind.at, n.remind.repeat, now) : n.remind.at)}`}
              </span>
            )}
            {folder && !filter.folder && (
              <span className="nt-badge" data-color={folder.color}>
                <bdi>{folder.name}</bdi>
              </span>
            )}
          </footer>
        </div>
      </article>
    );
  };
  const tall = (n: N.NoteMeta) => 70 + (n.title ? 24 : 0) + Math.min(7, n.snippet.length / 24 + (n.todos?.length ?? 0)) * 20 + (n.thumb ? 130 : 0);
  const grid = (list: N.NoteMeta[]) => (
    <div className="nt-grid" data-list={view.list || undefined}>
      {N.columnsOf(list, cols, tall).map((c, i) => (
        <div key={i}>{c.map(card)}</div>
      ))}
    </div>
  );

  const setShelf = (shelf: N.Shelf) => (setVault(false), unpick(), setFilter({ ...N.NO_FILTER, shelf }));
  const moreItems: MoreItem[] = [
    { label: w.sort, icon: ArrowDownUp, run: () => setMenu("sort"), group: 0 },
    { label: w.select, icon: CheckCheck, run: () => setPicked(new Set()), group: 0 },
    { label: w.folders, icon: FolderIcon, run: () => setSheet("folders"), group: 0 },
    { label: w.remindersList, icon: Bell, run: () => setShelf("reminders"), group: 1 },
    { label: w.hiddenNotes, icon: EyeOff, run: () => (unpick(), setFilter(N.NO_FILTER), setVault(true)), group: 1 },
    { label: w.archiveShelf, icon: Archive, run: () => setShelf("archive"), group: 1 },
    { label: w.trash, icon: Trash2, run: () => setShelf("trash"), group: 1 },
    { label: w.importFile, icon: FileInput, run: () => void importFiles(), group: 2 },
    { label: w.backup, icon: DatabaseBackup, run: () => void backup(), group: 2 },
    { label: w.backupRestore, icon: Undo2, run: () => void restore(), group: 2 },
  ];
  const sortItems: MoreItem[] = [
    ...(["updated", "created", "title", "color"] as const).map((k) => ({ label: w.sorts[k], run: () => setView({ sort: k }), checked: view.sort === k, group: 0 })),
    { label: w.reverse, run: () => setView({ reverse: !view.reverse }), checked: view.reverse, toggle: true, group: 1 },
  ];
  const newItems: MoreItem[] = [
    { label: w.newText, icon: Type, run: () => void create(), keys: "Ctrl N" },
    { label: w.newTodo, icon: ListChecks, run: () => void create("todo") },
    { label: w.newDraw, icon: PenLine, run: () => void create("draw") },
    { label: w.newPicture, icon: ImageIcon, run: () => void create("picture") },
    ...(isAndroid() ? [{ label: w.newPhoto, icon: Camera, run: () => void create("camera") }] : []),
    { label: w.newScan, icon: ScanLine, run: () => void create("scan") },
    { label: w.newVoice, icon: Mic, run: () => void create("voice") },
    { label: w.fromTemplate, icon: LayoutTemplate, run: () => setSheet("templates"), group: 1 },
  ];
  const ctx = context && s.notes.find((n) => n.id === context.id);
  const contextItems: MoreItem[] = ctx
    ? ctx.trashed
      ? [
          { label: w.restore, icon: Undo2, run: () => void store.patch([ctx.id], { trashed: undefined }) },
          { label: w.deleteForever, icon: Trash2, run: () => forever([ctx.id]) },
        ]
      : [
          { label: ctx.pinned ? w.unpin : w.pin, icon: Pin, run: () => void store.patch([ctx.id], { pinned: !ctx.pinned }), group: 0 },
          { label: w.select, icon: CheckCheck, run: () => toggle(ctx.id), group: 0 },
          { label: w.color, icon: Palette, run: () => (setPicked(new Set([ctx.id])), setSheet("colors")), group: 0 },
          { label: w.duplicate, icon: CopyPlus, run: () => void store.duplicate(ctx.id, w.copyOf), group: 0 },
          ...s.folders.slice(0, 6).map((f) => ({ label: w.moveTo(f.name), icon: FolderIcon, run: () => void store.patch([ctx.id], { folder: f.id }), checked: ctx.folder === f.id ? true : undefined, group: 1 })),
          { label: ctx.archived ? w.unarchive : w.archive, icon: Archive, run: () => void store.patch([ctx.id], { archived: !ctx.archived }), group: 2 },
          { label: w.toTrash, icon: Trash2, run: () => void toTrash([ctx.id]), group: 2 },
        ]
    : [];
  const iconBtn = (label: string, Icon: typeof Pin, run: () => void, off = !ids.length) => (
    <button key={label} type="button" className="icon-btn" disabled={off} onClick={run} aria-label={label} title={label}>
      <Icon size={ICON.md} />
    </button>
  );
  const heading = vault ? w.hiddenNotes : filter.shelf === "trash" ? w.trash : filter.shelf === "archive" ? w.archiveShelf : filter.shelf === "reminders" ? w.remindersList : w.notes;
  const all = picked && shown.length > 0 && ids.length === shown.length;

  const listPane = (
    <div className="nt-list" ref={list} hidden={!!open && !beside} style={split ? { flexBasis: listWidth } : undefined} onKeyDown={onGridKey}>
      {picked ? (
        <header className="w-bar nt-pickbar">
          {iconBtn(t.close, X, unpick, false)}
          <strong role="status">{w.picked(ids.length)}</strong>
          <span className="w-grow" />
          {iconBtn(all ? w.selectNone : w.selectAll, CheckCheck, () => setPicked(all ? new Set() : new Set(shown.map((n) => n.id))), false)}
          {filter.shelf === "trash" ? (
            <>
              {iconBtn(w.restore, Undo2, () => (void store.patch(ids, { trashed: undefined }), onToast(w.restored(ids.length)), unpick()))}
              {iconBtn(w.deleteForever, Trash2, () => (forever(ids), unpick()))}
            </>
          ) : (
            <>
              {iconBtn(w.pin, Pin, () => {
                const on = shown.some((n) => picked.has(n.id) && !n.pinned);
                void store.patch(ids, { pinned: on });
                unpick();
              })}
              {iconBtn(w.color, Palette, () => setSheet("colors"))}
              <div className="tone-wrap">
                {iconBtn(w.move, FolderIcon, () => setMenu("move"))}
                {menu === "move" && (
                  <MoreMenu
                    label={w.move}
                    onClose={() => setMenu(null)}
                    items={[
                      ...[{ id: null as string | null, name: w.noFolder }, ...s.folders].map((f) => ({ label: f.name, icon: FolderIcon, run: () => (void store.patch(ids, { folder: f.id }), unpick()) })),
                      { label: w.folderNew, icon: FolderPlus, run: () => setAsk(newFolder(store, w, (id) => (void store.patch(ids, { folder: id }), unpick()))), group: 1 },
                    ]}
                  />
                )}
              </div>
              {iconBtn(w.saveOne, Download, () => setSheet("save"))}
              {iconBtn(w.toTrash, Trash2, () => void toTrash(ids))}
            </>
          )}
        </header>
      ) : (
        <header className="nt-head">
          {place && (
            <button type="button" className="icon-btn" onClick={() => (setVault(false), setFilter(N.NO_FILTER))} aria-label={w.back} title={w.back}>
              <ArrowRight size={ICON.md} className="nt-back" />
            </button>
          )}
          <div className="w-grow">
            <h1>{tab === "tasks" && !place ? w.tasks : heading}</h1>
            <p>{tab === "tasks" && !place ? w.tasksLeft(s.tasks.filter((x) => !x.done).length) : vault && !unlocked ? "" : w.noteCount(shown.length)}</p>
          </div>
          {tab === "notes" && filter.shelf === "notes" && (!vault || unlocked) && iconBtn(w.search, Search, () => (searching ? endSearch() : (setSearching(true), setTimeout(() => searchBox.current?.focus()))), false)}
          {tab === "notes" && !place && !split && iconBtn(view.list ? w.asCards : w.asList, view.list ? LayoutGrid : Rows3, () => setView({ list: !view.list }), false)}
          {unlocked && iconBtn(w.pwChange, KeyRound, () => setSheet("password"), false)}
          {unlocked && iconBtn(w.lockNow, Lock, () => (void lock(), setVault(false)), false)}
          {filter.shelf === "trash" && shown.length > 0 && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => forever(shown.map((n) => n.id))}>
              {w.emptyTrash}
            </button>
          )}
          {!place && tab === "notes" && (
            <div className="tone-wrap">
              {iconBtn(t.moreActions, EllipsisVertical, () => setMenu("more"), false)}
              {menu === "more" && <MoreMenu items={moreItems} onClose={() => setMenu((m) => (m === "more" ? null : m))} />}
              {menu === "sort" && <MoreMenu items={sortItems} label={w.sort} onClose={() => setMenu(null)} />}
            </div>
          )}
          {/* Last, where the buttons before it come and go: the two halves stay under the finger. */}
          {!place && (
            <div className="segmented nt-tabs" role="group" aria-label={w.notes}>
              <button type="button" aria-pressed={tab === "notes"} onClick={() => setTab("notes")} aria-label={w.notes} title={w.notes}>
                <StickyNote size={ICON.md} />
              </button>
              <button type="button" aria-pressed={tab === "tasks"} onClick={() => setTab("tasks")} aria-label={w.tasks} title={w.tasks}>
                <ListChecks size={ICON.md} />
              </button>
            </div>
          )}
        </header>
      )}
      {tab === "tasks" && !place ? (
        <div className="nt-body">
          <TasksTab store={store} tasks={s.tasks} onToast={onToast} onToNote={(x) => (store.setTasks(store.get().tasks.filter((y) => y.id !== x.id)), void create(null, EMPTY, x.text))} />
        </div>
      ) : vault && !unlocked ? (
        <div className="nt-body">
          <VaultDoor store={store} hasVault={s.hasVault} onOpen={() => setFilter(N.NO_FILTER)} />
        </div>
      ) : (
        <div className="nt-body">
          {searching && (
            <div className="nt-search" role="search">
              <div className="nt-searchbox">
                <Search size={ICON.sm} aria-hidden />
                <input ref={searchBox} dir={filter.query ? "auto" : undefined} value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} placeholder={w.searchNotes} aria-label={w.searchNotes} enterKeyHint="search" />
                <button type="button" className="icon-btn icon-btn-sm" onClick={endSearch} aria-label={w.clearSearch} title={w.clearSearch}>
                  <X size={ICON.sm} />
                </button>
              </div>
              {!vault && (
                <div className="w-chips">
                  {(["image", "tasks", "audio", "remind"] as const).map((k) => (
                    <button key={k} type="button" className="chip" aria-pressed={filter.has === k} onClick={() => setFilter({ ...filter, has: filter.has === k ? null : k })}>
                      {w.has[k]}
                    </button>
                  ))}
                  <ColorRow value={filter.color} label={w.color} onPick={(c) => setFilter({ ...filter, color: filter.color === c ? null : c })} />
                </div>
              )}
            </div>
          )}
          {!place && (s.folders.length > 0 || tags.length > 0) && (
            <nav className="w-chips nt-chips" aria-label={w.folders}>
              <button type="button" className="chip" aria-pressed={!filter.folder && !filter.tag} onClick={() => setFilter({ ...filter, folder: null, tag: null })}>
                {w.all}
              </button>
              {s.folders.map((f) => (
                <button key={f.id} type="button" className="chip" data-color={f.color} aria-pressed={filter.folder === f.id} onClick={() => setFilter({ ...filter, folder: filter.folder === f.id ? null : f.id, tag: null })}>
                  <i aria-hidden />
                  <bdi>{f.name}</bdi>
                  <small>{N.countIn(s.notes, f.id)}</small>
                </button>
              ))}
              {s.folders.length > 0 && (
                <button type="button" className="chip" aria-pressed={filter.folder === "none"} onClick={() => setFilter({ ...filter, folder: filter.folder === "none" ? null : "none", tag: null })}>
                  {w.noFolder}
                  <small>{N.countIn(s.notes, null)}</small>
                </button>
              )}
              {tags.map(([tag, n]) => (
                <button key={tag} type="button" className="chip nt-tagchip" aria-pressed={filter.tag === tag} onClick={() => setFilter({ ...filter, tag: filter.tag === tag ? null : tag, folder: null })}>
                  <bdi>#{tag}</bdi>
                  <small>{n}</small>
                </button>
              ))}
            </nav>
          )}
          {filter.shelf === "trash" && <p className="settings-hint nt-pad">{w.trashHint(N.TRASH_DAYS)}</p>}
          {s.failed && (
            <div className="w-empty" role="alert">
              <h2>{w.loadFailed}</h2>
              <button type="button" className="btn btn-primary" onClick={() => void store.load()}>
                {w.tryAgain}
              </button>
            </div>
          )}
          {s.ready && !shown.length && (
            <div className="w-empty">
              <StickyNote size={ICON.xl} aria-hidden />
              <h2>{filter.query || filter.has || filter.color || filter.tag ? w.noMatch : filter.shelf === "trash" ? w.trashEmpty : place ? w.nothingHere : filter.folder ? w.folderEmpty : w.notesEmpty}</h2>
              {!place && !filter.query && <p>{w.notesEmptySub}</p>}
            </div>
          )}
          {pinned.length > 0 && (
            <>
              <h2 className="nt-section">{w.pinned}</h2>
              {grid(pinned)}
              {rest.length > 0 && <h2 className="nt-section">{w.others}</h2>}
            </>
          )}
          {rest.length > 0 && grid(rest)}
        </div>
      )}
      {tab === "notes" && !picked && (filter.shelf === "notes" || unlocked) && (!vault || unlocked) && (
        <div className="nt-fab">
          <div className="tone-wrap">
            <button type="button" className="nt-fab-more" aria-haspopup="menu" aria-expanded={menu === "new"} onClick={() => setMenu("new")} aria-label={w.newKinds} title={w.newKinds}>
              <ChevronUp size={ICON.sm} />
            </button>
            {menu === "new" && <MoreMenu items={newItems} label={w.newKinds} onClose={() => setMenu(null)} />}
          </div>
          <button type="button" className="nt-fab-main" onClick={() => void create()} aria-label={w.newNote} title={w.newNote}>
            <Plus size={ICON.xl} />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="notes" ref={box} data-beside={split ? "" : undefined}>
      {/* Hidden under a note, not gone: coming back finds the list where it was. */}
      {listPane}
      {open && (
        <NoteEditor
          key={open.n}
          store={store}
          meta={open.meta}
          here={here}
          doc={open.doc}
          isNew={open.isNew}
          start={open.start}
          query={open.query}
          beside={beside}
          folders={s.folders}
          flushRef={flush}
          onClose={() => setOpen((o) => (o?.n === open.n ? null : o))}
          onLook={(l) => saveToolOpts("noteLook", l)}
          onToast={onToast}
          onToDocs={onToDocs}
        />
      )}
      <FoldersSheet show={sheet === "folders"} store={store} folders={s.folders} notes={s.notes} onAsk={(a) => (setSheet(null), setAsk({ ...a, run: (v) => (a.run(v), setSheet("folders")) }))} onClose={() => setSheet(null)} onToast={onToast} />
      <TemplatesSheet
        show={sheet === "templates"}
        mine={s.templates}
        onClose={() => setSheet(null)}
        onRemove={(m) => {
          const before = s.templates;
          store.setTemplates(before.filter((x) => x.id !== m.id));
          onToast(w.templateRemoved, () => store.setTemplates(before));
        }}
        onPick={(x) => {
          setSheet(null);
          if (typeof x === "string") void create(null, templateDoc(x, lang, t.locale), w.noteTemplates[x]);
          else void create(null, x.doc, x.title);
        }}
      />
      <WSheet show={sheet === "password"} title={w.pwChange} onClose={() => setSheet(null)}>
        {sheet === "password" && <VaultDoor store={store} hasVault changing onOpen={() => (setSheet(null), onToast(w.pwChanged))} />}
      </WSheet>
      <WSheet show={sheet === "colors"} title={w.color} onClose={() => setSheet(null)}>
        <ColorRow value={null} label={w.color} onPick={(color) => (void store.patch(ids, { color }), setSheet(null), unpick())} />
      </WSheet>
      <ExportSheet show={sheet === "save"} title={w.notes} fallback={w.notes} html={exportHtml} setup={DEFAULT_SETUP} onClose={() => setSheet(null)} onToast={onToast} />
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
      {ctx && context && <MoreMenu items={contextItems} at={context} onClose={() => setContext(null)} />}
    </div>
  );
}
