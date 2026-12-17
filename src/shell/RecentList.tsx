import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { searchFiles, type FileHit, type TextOf } from "../files/searchAll";
import { readProgress, RECENT_MAX, recentGroup, sortRecent, type RecentGroup } from "../files/recent";
import { Search, X, Lock, Star, FileSearch, FolderSearch, Ellipsis, FolderOpen, ArrowDownAZ, Clock, ExternalLink, Copy } from "lucide-react";
import { loadRecentSort, saveRecentSort } from "../prefs";
import { useLang } from "../i18n";
import Presence, { EXIT_MS } from "../ui/Presence";
import MoreMenu from "../reader/MoreMenu";
import { useT } from "../i18n";
import type { RecentItem } from "../files/recent";
import { ago, shortDate } from "./time";
import { copyText } from "../ui/clipboard";
import { ICON } from "./icons";
import Illustration from "./Illustration";
import FileName from "../ui/FileName";

type Props = {
  items: RecentItem[];
  onOpen(item: RecentItem): void;
  /** A file was pressed (pointer down): it can start loading before the click. */
  onPress?(item: RecentItem): void;
  onRemove(item: RecentItem): void;
  onStar?(item: RecentItem): void;
  /** Desktop: shows the file in its folder. */
  onReveal?(item: RecentItem): void;
  /** Reads a file's text, to search inside all the files; and opens a file at a page. */
  textOf?: TextOf;
  onOpenAt?(item: RecentItem, page: number): void;
  /** Desktop: asks for a folder and gives the PDFs in it, to search inside them too. */
  folderFiles?(): Promise<{ name: string; items: RecentItem[] } | null>;
  /** A short message (the path was copied, or couldn't be). */
  onNotice?(msg: string): void;
  /** The file just closed, once: its row takes the focus, so the keyboard carries on from where it was. */
  takeFocusKey?(): string | null;
};

/** A row's tooltip: where the file is on disk, or its name (an Android address means nothing to people). */
export function recentTip(item: RecentItem): string {
  return item.ref.kind === "path" && !item.ref.path.startsWith("dev:") ? item.ref.path : item.name;
}

function folderOf(item: RecentItem): string {
  if (item.ref.kind !== "path" || item.ref.path.startsWith("dev:")) return "";
  const parts = item.ref.path.split(/[\\/]/);
  parts.pop();
  return parts.slice(-2).join("/");
}

/** Matches a file name ignoring case and Arabic marks, so "تقرير" finds "تَقْرِير". */
export function matchesName(name: string, query: string): boolean {
  const norm = (s: string) => s.normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0300-\u036f]/g, "").toLowerCase();
  return norm(name).includes(norm(query.trim()));
}

// The filter (and searching inside the files) appears once there is more than one file.
const FILTER_FROM = 2;

export default function RecentList({ items, onOpen, onPress, onRemove, onStar, onReveal, textOf, onOpenAt, folderFiles, onNotice, takeFocusKey }: Props) {
  const t = useT();
  const [query, setQuery] = useState("");
  const { lang } = useLang();
  const [sort, setSort] = useState(loadRecentSort);
  // Searching inside the files: what was asked, what came back, and whether it is still running.
  const [inside, setInside] = useState<{ q: string; hits: FileHit[]; done: boolean; failed: number; folder?: string; empty?: boolean } | null>(null);
  const searching = useRef<AbortController | null>(null);
  useEffect(() => {
    // A new query (or none) ends a search for the old one.
    if (inside && inside.q !== query.trim()) {
      searching.current?.abort();
      setInside(null);
    }
  }, [query, inside]);
  useEffect(() => () => searching.current?.abort(), []);
  const searchInside = (list = items, folder?: string) => {
    if (!textOf) return;
    const q = query.trim();
    searching.current?.abort();
    const ctl = new AbortController();
    searching.current = ctl;
    setInside({ q, hits: [], done: !list.length, failed: 0, ...(folder !== undefined ? { folder, empty: !list.length } : {}) });
    searchFiles(list, q, textOf, (hit) => !ctl.signal.aborted && setInside((s) => (s && s.q === q ? { ...s, hits: [...s.hits, hit] } : s)), ctl.signal).then(
      (r) => !ctl.signal.aborted && setInside((s) => (s && s.q === q ? { ...s, done: true, failed: r.failed } : s)),
    );
  };
  // A removed row folds away before it leaves the list; a row that comes back (Undo) flashes once.
  const [removing, setRemoving] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    const keys = new Set(items.map((i) => i.key));
    // Only after the list has loaded once: the first load is not "coming back".
    if (seen.current?.size) setFresh(new Set([...keys].filter((k) => !seen.current!.has(k))));
    seen.current = keys;
  }, [items]);
  const remove = (item: RecentItem) => {
    setRemoving(item.key);
    setTimeout(() => {
      setRemoving(null);
      onRemove(item);
    }, EXIT_MS);
  };
  // Touch screens: a row's star and remove sit in one ⋯ menu, so the list isn't a column of buttons.
  const [menuFor, setMenuFor] = useState<RecentItem | null>(null);
  // Where the menu opens: at the pointer (right click) or under ⋯; phones always get a sheet.
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const openMenu = (item: RecentItem, at: { x: number; y: number } | null) => {
    setMenuAt(window.matchMedia?.("(max-width: 719px)").matches ? null : at);
    setMenuFor(item);
  };
  const closeMenu = useCallback(() => setMenuFor(null), []);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const key = takeFocusKey?.();
    if (!key) return;
    const row = [...(list.current?.querySelectorAll<HTMLElement>(".recent-open") ?? [])].find((b) => b.dataset.key === key);
    row?.focus();
    row?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (items.length === 0)
    return (
      <ul className="recent-list">
        <li className="recent-empty">
          <Illustration kind="sheets" />
          {t.recentEmpty}
        </li>
      </ul>
    );
  const now = Date.now();
  const when = (time: number) => {
    const a = ago(time, now);
    return a.unit === "now"
      ? t.justNow
      : a.unit === "min"
        ? t.minutesAgo(a.n)
        : a.unit === "h"
          ? t.hoursAgo(a.n)
          : a.unit === "d"
            ? t.daysAgo(a.n)
            : shortDate(time, now, t.locale);
  };
  const shown = sortRecent(query.trim() ? items.filter((i) => matchesName(i.name, query)) : items, sort, lang);
  // By date, the list gets headings (Starred, Today, This week, Older) once it spans more than one.
  const groups = sort === "recent" && !query.trim() ? shown.map((i) => recentGroup(i, now)) : null;
  const headed = !!groups && new Set(groups).size > 1;
  // ↑/↓ step between the rows' open buttons, Home/End go to the ends (↑ from the first: the filter).
  const onListKey = (e: React.KeyboardEvent<HTMLUListElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>(".recent-open") ?? [])];
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    const to = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : i + (e.key === "ArrowDown" ? 1 : -1);
    if (to < 0) list.current?.parentElement?.querySelector<HTMLElement>(".recent-filter input")?.focus();
    else rows[Math.min(to, rows.length - 1)]?.focus();
  };
  return (
    <>
    {items.length >= FILTER_FROM && (
      <div className="recent-tools">
      <label className="recent-filter">
        <Search size={ICON.sm} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          // Enter opens the first match, ↓ moves into the list.
          onKeyDown={(e) => {
            if (e.key === "Enter" && query.trim() && shown[0]) {
              e.preventDefault();
              onOpen(shown[0]);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              list.current?.querySelector<HTMLElement>(".recent-open")?.focus();
            }
          }}
          placeholder={t.recentFilter}
          aria-label={t.recentFilter}
          aria-describedby="recent-count"
          dir="auto"
        />
        <span className="sr-only" role="status" id="recent-count">
          {query.trim() ? t.commentsShown(shown.length, items.length) : ""}
        </span>
        {query && (
          <button type="button" className="field-clear" onClick={() => setQuery("")} aria-label={t.clear} title={t.clear}>
            <X size={ICON.sm} />
          </button>
        )}
      </label>
      <button
        type="button"
        className="icon-btn"
        onClick={() => {
          const next = sort === "recent" ? "name" : "recent";
          setSort(next);
          saveRecentSort(next);
        }}
        aria-label={sort === "recent" ? t.recentSortName : t.recentSortRecent}
        title={sort === "recent" ? t.recentSortName : t.recentSortRecent}
      >
        {sort === "recent" ? <ArrowDownAZ size={ICON.md} /> : <Clock size={ICON.md} />}
      </button>
      </div>
    )}
    <ul className="recent-list" ref={list} onKeyDown={onListKey}>
      {shown.length === 0 && (
        <li className="recent-empty">
          <Illustration kind="search" />
          {t.recentNoMatch}
        </li>
      )}
      {shown.map((item, k) => {
        const folder = folderOf(item);
        const group = headed ? groups![k] : null;
        const progress = readProgress(item);
        return (
          <Fragment key={item.key}>
          {group && group !== groups![k - 1] && (
            <li className="recent-group" role="presentation">
              <h3>{t.recentGroups[group as RecentGroup]}</h3>
            </li>
          )}
          <li
            className={`recent-item${item.starred ? " starred" : ""}${removing === item.key ? " removing" : fresh.has(item.key) ? " flash" : ""}`}
            // Right-click (or long press, or the menu key) opens the row's menu, as in a file manager.
            onContextMenu={(e) => {
              e.preventDefault();
              // The menu key (or Shift+F10) reports no pointer: the menu opens at the row then.
              const r = e.currentTarget.getBoundingClientRect();
              openMenu(item, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: r.left + r.width / 2, y: r.top + r.height / 2 });
            }}
          >
            <button
              className="recent-open"
              data-key={item.key}
              onClick={() => onOpen(item)}
              onPointerDown={(e) => e.button === 0 && onPress?.(item)}
              title={recentTip(item)}
              aria-keyshortcuts={onStar ? "Delete S" : "Delete"}
              onKeyDown={(e) => {
                // Delete removes the focused file from the list (it can be undone); S stars it.
                if (e.key === "Delete" && removing !== item.key) {
                  e.preventDefault();
                  remove(item);
                } else if (e.code === "KeyS" && !e.ctrlKey && !e.metaKey && !e.altKey && onStar) {
                  e.preventDefault();
                  onStar(item);
                }
              }}
            >
              {item.thumb ? (
                <img className="recent-thumb" src={item.thumb} alt="" aria-hidden="true" loading="lazy" decoding="async" />
              ) : (
                <span className="recent-icon fold" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              )}
              <span className="recent-text">
                {/* The lock sits on the UI's start side, apart from the name, whatever the name's own direction. */}
                <span className="recent-name-row">
                  {item.locked && <Lock size={ICON.sm} className="recent-lock" aria-label={t.recentLocked} />}
                  <span className="recent-name">
                    <FileName name={item.name} />
                  </span>
                </span>
                <span className="recent-meta">
                  {[folder, item.pages ? t.recentPageOf(item.lastPage, item.pages) : t.recentPage(item.lastPage), when(item.openedAt)].filter(Boolean).join(" · ")}
                </span>
                {/* How far through the file the reading got. */}
                {progress !== null && progress > 0 && <span className="recent-progress" style={{ "--p": progress } as React.CSSProperties} aria-hidden />}
              </span>
            </button>
            {onStar && (
              <button
                className="icon-btn recent-star"
                onClick={() => onStar(item)}
                aria-pressed={!!item.starred}
                aria-label={item.starred ? t.unstar : t.star}
                title={item.starred ? t.unstar : t.star}
              >
                <Star size={ICON.sm} fill={item.starred ? "currentColor" : "none"} />
              </button>
            )}
            <button
              className="icon-btn recent-remove"
              onClick={() => remove(item)}
              disabled={removing === item.key}
              aria-label={t.removeFromRecent}
              title={t.removeFromRecent}
            >
              <X size={ICON.sm} />
            </button>
            <button
              className="icon-btn recent-more"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                openMenu(item, { x: document.documentElement.dir === "rtl" ? r.left : r.right, y: r.bottom + 4 });
              }}
              aria-haspopup="menu"
              aria-expanded={menuFor?.key === item.key}
              aria-label={`${t.moreActions}: ${item.name}`}
            >
              <Ellipsis size={ICON.md} />
            </button>
          </li>
          </Fragment>
        );
      })}
    </ul>
    {createPortal(
      <Presence show={!!menuFor}>
        {menuFor && (
          <MoreMenu
            sheet={!menuAt}
            at={menuAt}
            label={menuFor.name}
            title={menuFor.name}
            onClose={closeMenu}
            items={[
              // Open first, as in a file manager's menu.
              { label: t.openFile, icon: ExternalLink, run: () => onOpen(menuFor) },
              ...(onStar ? [{ group: 1, label: menuFor.starred ? t.unstar : t.star, icon: Star, run: () => onStar(menuFor), keys: onReveal ? "S" : undefined }] : []),
              ...(onReveal && menuFor.ref.kind === "path" ? [{ group: 1, label: t.showInFolder, icon: FolderOpen, run: () => onReveal(menuFor) }] : []),
              ...(onReveal && menuFor.ref.kind === "path"
                ? [
                    {
                      group: 1,
                      label: t.copyPath,
                      icon: Copy,
                      run: () => {
                        const path = (menuFor.ref as { path: string }).path;
                        copyText(path).then(
                          () => onNotice?.(t.pathCopied),
                          () => onNotice?.(t.copyFailed),
                        );
                      },
                    },
                  ]
                : []),
              { group: 2, label: t.removeFromRecent, icon: X, run: () => remove(menuFor), keys: onReveal ? "Delete" : undefined },
            ]}
          />
        )}
      </Presence>,
      document.body,
    )}
    {textOf && query.trim().length >= 2 && !inside && (
      <div className="recent-inside-btns">
        <button type="button" className="btn btn-sm recent-inside-btn" onClick={() => searchInside()}>
          <FileSearch size={ICON.sm} />
          <span>{t.recentSearchInside(query.trim())}</span>
        </button>
        {folderFiles && (
          <button
            type="button"
            className="btn btn-sm btn-ghost recent-inside-btn"
            onClick={async () => {
              const got = await folderFiles().catch(() => null);
              if (got) searchInside(got.items, got.name);
            }}
          >
            <FolderSearch size={ICON.sm} />
            <span>{t.recentSearchFolder}</span>
          </button>
        )}
      </div>
    )}
    {inside && (
      <section className="recent-inside" aria-live="polite">
        <h3>{inside.folder !== undefined ? t.recentInsideFolder(inside.folder) : t.recentInside}</h3>
        {inside.hits.length > 0 && (
          <ul className="recent-hits">
            {inside.hits.map((h) => (
              <li key={h.item.key}>
                <button className="recent-hit" onClick={() => onOpenAt?.(h.item, h.page)}>
                  <span className="recent-name">
                    <FileName name={h.item.name} />
                  </span>
                  <span className="recent-meta">{[t.recentPage(h.page), t.recentHitCount(h.count)].join(" · ")}</span>
                  <span className="recent-snippet" dir="auto">
                    {h.snippet[0]}
                    <mark>{h.snippet[1]}</mark>
                    {h.snippet[2]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="settings-hint" role="status">
          {!inside.done ? t.recentSearching : inside.hits.length ? "" : inside.empty ? t.recentFolderEmpty : t.recentInsideNone}
          {inside.done && inside.failed > 0 ? ` ${t.recentInsideFailed(inside.failed)}` : ""}
        </p>
      </section>
    )}
    {items.length >= RECENT_MAX && <p className="recent-cap">{t.recentCap(RECENT_MAX)}</p>}
    </>
  );
}
