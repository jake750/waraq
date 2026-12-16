import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ClipboardCopy, MessageSquare, PenLine, Search } from "lucide-react";
import { useT, type Strings } from "../i18n";
import { ICON } from "../shell/icons";
import { onRovingKey } from "../ui/roving";
import { commentAuthors, commentCount, commentsText, filterComments, type Comment, type CommentKind } from "./comments";

/** A search box shows once there are this many comments. */
const SEARCH_FROM = 8;

export type CommentsState = { list: Comment[]; done: number; total: number };

type Props = {
  state: CommentsState | null;
  /** The comment last picked (its id). */
  selected: string | null;
  onPick(c: Comment): void;
  /** Opens the editor at a page (1-based), where comments can be answered, changed or added. */
  onEdit?(page: number): void;
  /** The page on screen (1-based): the editor opens here when nothing is picked. */
  current: number;
  /** Copies the shown comments as text. */
  onCopy?(text: string): void;
};

export function commentKindLabel(t: Strings, k: CommentKind): string {
  switch (k) {
    case "caret":
      return t.edCaretKind;
    case "polygon":
      return t.edPolygon;
    case "polyline":
      return t.edPolyline;
    case "stamp":
      return t.commentsStamp;
    case "file":
      return t.edAttachKind;
    default:
      return t.edKinds[k];
  }
}

/** The comment after (or before) the picked one, or after the page on screen when none is picked. */
export function stepComment(list: Comment[], selected: string | null, current: number, dir: 1 | -1): Comment | null {
  if (!list.length) return null;
  const i = list.findIndex((c) => c.id === selected);
  if (i >= 0) return list[i + dir] ?? null;
  return dir > 0 ? (list.find((c) => c.page >= current) ?? null) : ([...list].reverse().find((c) => c.page <= current) ?? null);
}

function Item({ c, t, reply }: { c: Comment; t: Strings; reply?: boolean }) {
  const when = c.date ? new Date(c.date).toLocaleDateString(t.locale, { day: "numeric", month: "short", year: "numeric" }) : "";
  const meta = [c.author, when].filter(Boolean).join(" · ");
  return (
    <>
      {!reply && (
        <span className="cm-head">
          <span className="cm-kind">{commentKindLabel(t, c.kind)}</span>
          <span className="cm-page">{t.edPage(c.page)}</span>
        </span>
      )}
      {c.quote && (
        <q className="cm-quote" dir="auto">
          {c.quote}
        </q>
      )}
      {c.text ? (
        <span className="cm-text" dir="auto">
          {c.text}
        </span>
      ) : (
        !c.quote && !reply && <span className="cm-empty">{t.commentsNoText}</span>
      )}
      {meta && (
        <span className="cm-meta" dir="auto">
          {meta}
        </span>
      )}
    </>
  );
}

/** The comments already in the file, in page order: pick one to go to it on its page. */
export default function CommentsPanel({ state, selected, onPick, onEdit, current, onCopy }: Props) {
  const t = useT();
  const all = state?.list ?? [];
  // One author's comments, or the ones that say something: the list and the steps follow.
  const [author, setAuthor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const authors = commentAuthors(all);
  const list = filterComments(all, author && authors.includes(author) ? author : null, query);
  const filtered = list.length !== all.length;
  // The picked comment stays in sight in the list (it may have been picked on the page).
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const scanning = state && state.done < state.total;
  const pickedPage = list.find((c) => c.id === selected)?.page ?? current;
  const step = (dir: 1 | -1) => {
    const c = stepComment(list, selected, current, dir);
    if (c) onPick(c);
  };
  return (
    <div className="cm-panel">
      <div className="cm-bar">
        <span className="cm-count" role="status" id="cm-count">
          {scanning ? t.commentsScanning(state.done, state.total) : filtered ? t.commentsShown(list.length, all.length) : list.length ? t.commentsCount(commentCount(list)) : ""}
        </span>
        {onCopy && list.length > 0 && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => onCopy(commentsText(list, (c) => [t.edPage(c.page), commentKindLabel(t, c.kind), c.author].filter(Boolean).join(" · ")))}
            aria-label={t.commentsCopy}
            title={t.commentsCopy}
          >
            <ClipboardCopy size={ICON.sm} />
          </button>
        )}
        <button type="button" className="icon-btn" onClick={() => step(-1)} disabled={!list.length} aria-label={t.commentsPrev} title={t.commentsPrev}>
          <ChevronUp size={ICON.sm} />
        </button>
        <button type="button" className="icon-btn" onClick={() => step(1)} disabled={!list.length} aria-label={t.commentsNext} title={t.commentsNext}>
          <ChevronDown size={ICON.sm} />
        </button>
      </div>
      {(authors.length > 1 || all.length >= SEARCH_FROM) && (
        <div className="cm-filter">
          {all.length >= SEARCH_FROM && (
            <label className="recent-filter">
              <Search size={ICON.sm} aria-hidden />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.commentsSearch} aria-label={t.commentsSearch} aria-describedby="cm-count" dir="auto" />
            </label>
          )}
          {authors.length > 1 && (
            <div className="chips" role="group" aria-label={t.commentsBy}>
              <button type="button" className="chip" aria-pressed={!author} onClick={() => setAuthor(null)}>
                {t.commentsAll}
              </button>
              {authors.map((a) => (
                <button key={a} type="button" className="chip" aria-pressed={author === a} onClick={() => setAuthor(author === a ? null : a)} dir="auto">
                  {a}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {list.length ? (
        <ul className="cm-list" ref={listRef} onKeyDown={onRovingKey}>
          {list.map((c) => (
            <li key={c.id} className={c.id === selected ? "current" : undefined}>
              <button type="button" className="cm-go" onClick={() => onPick(c)} aria-current={c.id === selected ? "true" : undefined}>
                <Item c={c} t={t} />
              </button>
              {c.replies.length > 0 && (
                <ul className="cm-replies">
                  {c.replies.flatMap(function all(r): Comment[] {
                    return [r, ...r.replies.flatMap(all)];
                  }).map((r) => (
                    <li key={r.id}>
                      <Item c={r} t={t} reply />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !scanning && (
          <p className="bm-empty">
            <MessageSquare size={ICON.lg} aria-hidden />
            {filtered ? t.searchNone : t.commentsEmpty}
          </p>
        )
      )}
      {onEdit && (
        <button type="button" className="btn btn-ghost btn-sm cm-edit" onClick={() => onEdit(pickedPage)}>
          <PenLine size={ICON.sm} aria-hidden />
          {t.commentsEdit}
        </button>
      )}
    </div>
  );
}
