import { useEffect, useRef, useState } from "react";
import { RECENT_MAX } from "../files/recent";
import { Search, X, Lock } from "lucide-react";
import { EXIT_MS } from "../ui/Presence";
import { useT } from "../i18n";
import type { RecentItem } from "../files/recent";
import { ago } from "./time";
import { ICON } from "./icons";
import Illustration from "./Illustration";
import FileName from "../ui/FileName";

type Props = { items: RecentItem[]; onOpen(item: RecentItem): void; onRemove(item: RecentItem): void };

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

// The filter appears once the list is long enough to need it.
const FILTER_FROM = 7;

export default function RecentList({ items, onOpen, onRemove }: Props) {
  const t = useT();
  const [query, setQuery] = useState("");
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
          : t.daysAgo(a.n);
  };
  const shown = query.trim() ? items.filter((i) => matchesName(i.name, query)) : items;
  return (
    <>
    {items.length >= FILTER_FROM && (
      <label className="recent-filter">
        <Search size={ICON.sm} aria-hidden />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.recentFilter} aria-label={t.recentFilter} dir="auto" />
        {query && (
          <button type="button" className="field-clear" onClick={() => setQuery("")} aria-label={t.clear} title={t.clear}>
            <X size={ICON.sm} />
          </button>
        )}
      </label>
    )}
    <ul className="recent-list">
      {shown.length === 0 && (
        <li className="recent-empty">
          <Illustration kind="search" />
          {t.recentNoMatch}
        </li>
      )}
      {shown.map((item) => {
        const folder = folderOf(item);
        return (
          <li key={item.key} className={`recent-item${removing === item.key ? " removing" : fresh.has(item.key) ? " flash" : ""}`}>
            <button className="recent-open" onClick={() => onOpen(item)} title={item.key}>
              {item.thumb ? (
                <img className="recent-thumb" src={item.thumb} alt="" aria-hidden="true" />
              ) : (
                <span className="recent-icon fold" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              )}
              <span className="recent-text">
                <span className="recent-name">
                  {item.locked && <Lock size={ICON.sm} className="recent-lock" aria-label={t.recentLocked} />}
                  <FileName name={item.name} />
                </span>
                <span className="recent-meta">
                  {[folder, t.recentPage(item.lastPage), when(item.openedAt)].filter(Boolean).join(" · ")}
                </span>
              </span>
            </button>
            <button
              className="icon-btn recent-remove"
              onClick={() => remove(item)}
              disabled={removing === item.key}
              aria-label={t.removeFromRecent}
              title={t.removeFromRecent}
            >
              <X size={ICON.sm} />
            </button>
          </li>
        );
      })}
    </ul>
    {items.length >= RECENT_MAX && <p className="recent-cap">{t.recentCap(RECENT_MAX)}</p>}
    </>
  );
}
