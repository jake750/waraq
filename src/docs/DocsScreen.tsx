import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ArrowDownUp, ArrowRight, ChevronDown, CopyPlus, EllipsisVertical, FileText, FolderOpen, FolderPlus, Folder as FolderIcon, LayoutGrid, Pencil, Plus, Rows3, Search, Star, Trash2, Undo2, X } from "lucide-react";
import { useLang, useT } from "../i18n";
import { loadToolOpts, saveToolOpts } from "../prefs";
import MoreMenu, { type MoreItem } from "../reader/MoreMenu";
import { BACK_SCREEN, useBack } from "../shell/back";
import { ICON } from "../shell/icons";
import { ago, dateFormat, shortDate } from "../shell/time";
import { haptic } from "../ui/haptic";
import { inTurn } from "../ui/idle";
import { usePhone } from "../ui/breakpoints";
import { EMPTY, type Rich } from "../write/engine";
import { exportBody } from "../write/export";
import "../write/fonts";
import "../write/write.css";
import "./docs.css";
import { newItemId } from "../write/library";
import { pickBlobs } from "../write/media";
import type { Toast } from "../write/parts";
import { useW } from "../write/strings";
import { AskSheet, type Ask } from "../write/WSheet";
import { richFromHtml } from "../notes/templates";
import DocEditor from "./DocEditor";
import { defaultSetup, listDocs, NO_DOC_FILTER, TRASH_DAYS, type DocBody, type DocFilter, type DocMeta, type DocSort } from "./docs";
import { previewOf, useDocs, type DocTemplate } from "./store";
import { DOC_TEMPLATES, docTemplate, type DocTemplateId } from "./templates";

type View = { sort: DocSort; list: boolean; templates: boolean };
const VIEW: View = { sort: "opened", list: false, templates: true };
type Open = { meta: DocMeta; body: DocBody; isNew: boolean; query: string; n: number };
const IMPORT = ".docx,.odt,.rtf,.txt,.md,.markdown,.html,.htm,.epub";

/** A page drawn small from clean HTML (it was sanitised when it was made). */
function MiniPage({ html, color }: { html: string; color?: string | null }) {
  // The screen shows first; its small pages are drawn right after it.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => inTurn(() => setDrawn(true)), []);
  return (
    <div className="dc-mini" style={color ? { background: color } : undefined} aria-hidden>
      <div className="rt dc-mini-in" dir="auto" dangerouslySetInnerHTML={{ __html: drawn ? html : "" }} />
    </div>
  );
}

export default function DocsScreen({ onToast, incoming, onTaken }: { onToast: Toast; /** A note sent here to become a document. */ incoming: { title: string; doc: Rich } | null; onTaken(): void }) {
  const t = useT();
  const w = useW();
  const { lang } = useLang();
  const phone = usePhone();
  const [s, store] = useDocs();
  const [view, setViewState] = useState(() => loadToolOpts("docsView", VIEW as View & Record<string, unknown>) as View);
  const setView = (v: Partial<View>) => {
    const next = { ...view, ...v };
    setViewState(next);
    saveToolOpts("docsView", next);
  };
  const [filter, setFilter] = useState<DocFilter>(NO_DOC_FILTER);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const [menu, setMenu] = useState<{ id: string | "sort"; x: number; y: number } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const flush = useRef<(() => Promise<void>) | null>(null);
  const seq = useRef(0);
  const toast = useRef(onToast);
  toast.current = onToast;
  useEffect(() => {
    store.onError = () => toast.current(w.saveError, undefined, "error");
    void store.load();
  }, [store, w]);

  const shown = useMemo(() => listDocs(s.docs, filter, view.sort), [s.docs, filter, view.sort]);
  const minis = useMemo(() => Object.fromEntries(DOC_TEMPLATES.map((id) => [id, exportBody(docTemplate(id, lang, t.locale).html)])) as Record<DocTemplateId, string>, [lang, t.locale]);

  const start = async (title: string, body: Partial<DocBody>) => {
    await flush.current?.();
    setOpen({ meta: store.create(title, filter.folder), body: { doc: EMPTY, setup: defaultSetup(), comments: [], ...body }, isNew: true, query: "", n: ++seq.current });
  };
  const openDoc = async (meta: DocMeta, query = "") => {
    await flush.current?.();
    const body = await store.body(meta.id).catch(() => null);
    if (!body) return onToast(w.docUnreadable, undefined, "error");
    if (!meta.trashed) void store.patch([meta.id], { opened: Date.now() });
    setOpen({ meta: { ...meta, opened: Date.now() }, body, isNew: false, query, n: ++seq.current });
  };
  useEffect(() => {
    if (!incoming) return;
    onTaken();
    void start(incoming.title, { doc: incoming.doc });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming]);
  const openFile = async () => {
    const [f] = await pickBlobs(IMPORT);
    if (!f) return;
    setBusy(true);
    try {
      const [{ fmtOf }, { toHtml }] = await Promise.all([import("../convert/formats"), import("../convert/toHtml")]);
      const fmt = fmtOf(f.name);
      if (!fmt) throw new Error("type");
      const out = await toHtml(new Uint8Array(await f.arrayBuffer()), fmt);
      await start(f.name.replace(/\.[^.]+$/, ""), { doc: richFromHtml(out.body) });
      onToast(w.importNote);
    } catch {
      onToast(w.importFailed(f.name), undefined, "error");
    } finally {
      setBusy(false);
    }
  };
  const makeCopy = async (id: string) => {
    const d = await store.duplicate(id, w.copyOf);
    if (d) {
      onToast(w.duplicated);
      if (open) void openDoc(d);
    }
  };
  const fromTemplate = (x: DocTemplateId | DocTemplate) => {
    if (typeof x !== "string") return void start(x.title, { doc: x.doc, setup: x.setup });
    const d = docTemplate(x, lang, t.locale);
    void start(w.docTemplates[x], { doc: richFromHtml(d.html), setup: d.setup });
  };
  const toTrash = (d: DocMeta) => {
    haptic();
    void store.patch([d.id], { trashed: Date.now() });
    onToast(w.docTrashed, () => void store.patch([d.id], { trashed: undefined }));
  };
  const forever = (ids: string[]) => setAsk({ title: w.deleteForever, label: w.deleteDocsSub(ids.length), ok: w.deleteForever, value: "", empty: true, run: () => void store.remove(ids) });

  const place = filter.trash;
  const endSearch = () => (setSearching(false), setFilter({ ...filter, query: "" }));
  useBack(!open && (searching || place), () => (searching ? endSearch() : setFilter(NO_DOC_FILTER)), BACK_SCREEN);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (open || document.querySelector('[aria-modal="true"]')) return;
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
    if (mod && e.code === "KeyN") void start("", {});
    else if (mod && e.code === "KeyF") setSearching(true);
    else if (e.key === "Escape" && searching) endSearch();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => !e.defaultPrevented && keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  if (open)
    return (
      <DocEditor
        key={open.n}
        store={store}
        meta={open.meta}
        body={open.body}
        isNew={open.isNew}
        query={open.query}
        phone={phone}
        flushRef={flush}
        onClose={() => setOpen((o) => (o?.n === open.n ? null : o))}
        onNew={() => void start("", {})}
        onOpenFile={() => void openFile()}
        onCopy={(id) => void makeCopy(id)}
        onStart={(title, b) => void start(title, b)}
        onToast={onToast}
      />
    );

  const now = Date.now();
  const when = (at: number) => {
    const a = ago(at, now);
    return a.unit === "date" ? shortDate(at, now, t.locale) : a.unit === "d" && a.n === 1 ? w.yesterday : a.unit === "now" ? w.justNow : dateFormat(t.locale, a.unit === "d" ? { weekday: "long" } : { hour: "2-digit", minute: "2-digit" }).format(at);
  };
  const at = menu && s.docs.find((d) => d.id === menu.id);
  const newFolder = (then?: (id: string) => void): Ask => ({
    title: w.folderNew,
    label: w.name,
    ok: w.create,
    run: (name) => {
      const id = newItemId();
      store.setFolders([...store.get().folders, { id, name }]);
      then?.(id);
    },
  });
  const items: MoreItem[] = menu?.id === "sort"
    ? (["opened", "updated", "created", "title"] as const).map((k) => ({ label: w.docSorts[k], run: () => setView({ sort: k }), checked: view.sort === k }))
    : at
      ? at.trashed
        ? [
            { label: w.restore, icon: Undo2, run: () => void store.patch([at.id], { trashed: undefined }) },
            { label: w.deleteForever, icon: Trash2, run: () => forever([at.id]) },
          ]
        : [
            { label: w.rename, icon: Pencil, run: () => setAsk({ title: w.rename, label: w.docName, value: at.title, ok: w.save, run: (title) => void store.patch([at.id], { title }) }), group: 0 },
            { label: at.starred ? w.unstar : w.star, icon: Star, run: () => void store.patch([at.id], { starred: !at.starred }), group: 0 },
            { label: w.makeCopy, icon: CopyPlus, run: () => void makeCopy(at.id), group: 0 },
            ...s.folders.slice(0, 8).map((f) => ({ label: w.moveTo(f.name), icon: FolderIcon, run: () => void store.patch([at.id], { folder: at.folder === f.id ? null : f.id }), checked: at.folder === f.id ? true : undefined, group: 1 })),
            { label: w.folderNew, icon: FolderPlus, run: () => setAsk(newFolder((id) => void store.patch([at.id], { folder: id }))), group: 1 },
            { label: w.toTrash, icon: Trash2, run: () => toTrash(at), group: 2 },
          ]
      : [];
  const openMenu = (id: string) => (e: MouseEvent<HTMLElement>) => {
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({ id, x: e.type === "contextmenu" ? e.clientX : r.left + r.width / 2, y: e.type === "contextmenu" ? e.clientY : r.bottom });
  };
  const folder = s.folders.find((f) => f.id === filter.folder);

  return (
    <div className="docs page-scroll">
      <div className="dc-inner">
        <header className="nt-head">
          {place && (
            <button type="button" className="icon-btn" onClick={() => setFilter(NO_DOC_FILTER)} aria-label={w.back} title={w.back}>
              <ArrowRight size={ICON.md} className="nt-back" />
            </button>
          )}
          <div className="w-grow">
            <h1>{place ? w.trash : w.docs}</h1>
            <p>{w.docCount(shown.length)}</p>
          </div>
          {place ? (
            shown.length > 0 && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => forever(shown.map((d) => d.id))}>
                {w.emptyTrash}
              </button>
            )
          ) : (
            <>
              <button type="button" className="icon-btn" aria-pressed={searching} onClick={() => (searching ? endSearch() : setSearching(true))} aria-label={w.search} title={w.search}>
                <Search size={ICON.md} />
              </button>
              <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void openFile()}>
                <FolderOpen size={ICON.sm} />
                {busy ? t.loading : w.openFile}
              </button>
            </>
          )}
        </header>

        {searching && (
          <div className="nt-searchbox dc-search" role="search">
            <Search size={ICON.sm} aria-hidden />
            <input autoFocus dir={filter.query ? "auto" : undefined} value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} placeholder={w.searchDocs} aria-label={w.searchDocs} enterKeyHint="search" />
            <button type="button" className="icon-btn icon-btn-sm" onClick={endSearch} aria-label={w.clearSearch} title={w.clearSearch}>
              <X size={ICON.sm} />
            </button>
          </div>
        )}

        {!place && !filter.query && (
          <section className="dc-start" aria-label={w.startNew}>
            <div className="dc-starthead">
              <h2>{w.startNew}</h2>
              <button type="button" className="link-btn" aria-expanded={view.templates} onClick={() => setView({ templates: !view.templates })}>
                {w.templates}
                <ChevronDown size={ICON.sm} data-folded={!view.templates || undefined} />
              </button>
            </div>
            <div className="dc-templates">
              <div className="dc-tpl">
                <button type="button" onClick={() => void start("", {})} aria-label={w.blankDoc}>
                  <span className="dc-mini dc-blank">
                    <Plus size={40} />
                  </span>
                  <strong>{w.blankDoc}</strong>
                </button>
              </div>
              {view.templates &&
                s.templates.map((x) => (
                  <div key={x.id} className="dc-tpl">
                    <button type="button" onClick={() => fromTemplate(x)}>
                      <MiniPage html={previewOf(x.doc)} color={x.setup.color} />
                      <strong dir="auto">{x.title}</strong>
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      onClick={() => {
                        const before = s.templates;
                        store.setTemplates(before.filter((y) => y.id !== x.id));
                        onToast(w.templateRemoved, () => store.setTemplates(before));
                      }}
                      aria-label={`${w.remove}: ${x.title}`}
                      title={w.remove}
                    >
                      <X size={ICON.sm} />
                    </button>
                  </div>
                ))}
              {view.templates &&
                DOC_TEMPLATES.map((id) => (
                  <div key={id} className="dc-tpl">
                    <button type="button" onClick={() => fromTemplate(id)}>
                      <MiniPage html={minis[id]} />
                      <strong>{w.docTemplates[id]}</strong>
                    </button>
                  </div>
                ))}
            </div>
          </section>
        )}

        <div className="dc-listhead">
          <h2>{folder?.name ?? (filter.starred ? w.starred : place ? "" : w.recentDocs)}</h2>
          <span className="w-grow" />
          {!place && (
            <button type="button" className="chip" aria-pressed={filter.starred} onClick={() => setFilter({ ...filter, starred: !filter.starred })}>
              <Star size={14} aria-hidden />
              {w.starred}
            </button>
          )}
          <button type="button" className="icon-btn" onClick={openMenu("sort")} aria-haspopup="menu" aria-label={w.sort} title={w.sort}>
            <ArrowDownUp size={ICON.md} />
          </button>
          <button type="button" className="icon-btn" onClick={() => setView({ list: !view.list })} aria-label={view.list ? w.asGrid : w.asList} title={view.list ? w.asGrid : w.asList}>
            {view.list ? <LayoutGrid size={ICON.md} /> : <Rows3 size={ICON.md} />}
          </button>
          {!place && (
            <button type="button" className="icon-btn" onClick={() => setFilter({ ...NO_DOC_FILTER, trash: true })} aria-label={w.trash} title={w.trash}>
              <Trash2 size={ICON.md} />
            </button>
          )}
        </div>
        {!place && s.folders.length > 0 && (
          <nav className="w-chips" aria-label={w.folders}>
            {s.folders.map((f) => (
              <span key={f.id} className="dc-folder">
                <button type="button" className="chip" aria-pressed={filter.folder === f.id} onClick={() => setFilter({ ...filter, folder: filter.folder === f.id ? null : f.id })}>
                  <FolderIcon size={14} aria-hidden />
                  <bdi>{f.name}</bdi>
                  <small>{s.docs.filter((d) => d.folder === f.id && !d.trashed).length}</small>
                </button>
                {filter.folder === f.id && (
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    onClick={() => {
                      const inIt = s.docs.filter((d) => d.folder === f.id).map((d) => d.id);
                      const before = s.folders;
                      store.setFolders(before.filter((x) => x.id !== f.id));
                      void store.patch(inIt, { folder: null });
                      setFilter({ ...filter, folder: null });
                      onToast(w.docFolderRemoved, () => (store.setFolders(before), void store.patch(inIt, { folder: f.id })));
                    }}
                    aria-label={`${w.remove}: ${f.name}`}
                    title={w.remove}
                  >
                    <X size={ICON.sm} />
                  </button>
                )}
              </span>
            ))}
          </nav>
        )}
        {place && <p className="settings-hint">{w.trashHint(TRASH_DAYS)}</p>}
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
            <FileText size={ICON.xl} aria-hidden />
            <h2>{filter.query || filter.starred || filter.folder ? w.noMatch : place ? w.trashEmpty : w.docsEmpty}</h2>
            {!place && !filter.query && !filter.starred && !filter.folder && <p>{w.docsEmptySub}</p>}
          </div>
        )}
        <ul className="dc-grid" data-list={view.list || undefined}>
          {shown.map((d) => (
            <li key={d.id} className="dc-card" onContextMenu={openMenu(d.id)}>
              <button type="button" className="dc-open" onClick={() => void openDoc(d, filter.query)} aria-label={d.title || w.untitled}>
                {!view.list && <MiniPage html={d.preview} color={d.color} />}
              </button>
              <div className="dc-cardfoot">
                <FileText size={ICON.md} aria-hidden className="dc-fileicon" />
                <div className="w-grow">
                  <strong dir="auto">{d.title || w.untitled}</strong>
                  <small>
                    {d.starred && <Star size={12} className="dc-starred" aria-label={w.starred} />} {when(view.sort === "title" ? d.updated : d[view.sort])} · {w.words(d.words)}
                  </small>
                </div>
                <button type="button" className="icon-btn" aria-haspopup="menu" onClick={openMenu(d.id)} aria-label={`${t.moreActions}: ${d.title || w.untitled}`} title={t.moreActions}>
                  <EllipsisVertical size={ICON.md} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {menu && items.length > 0 && <MoreMenu items={items} at={menu} label={at?.title || w.sort} onClose={() => setMenu(null)} />}
      <AskSheet ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}
