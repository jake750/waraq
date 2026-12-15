import { ChevronDown, ChevronUp, MessageSquare, PenLine } from "lucide-react";
import { useT, type Strings } from "../i18n";
import { ICON } from "../shell/icons";
import { commentCount, type Comment, type CommentKind } from "./comments";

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
export default function CommentsPanel({ state, selected, onPick, onEdit, current }: Props) {
  const t = useT();
  const list = state?.list ?? [];
  const scanning = state && state.done < state.total;
  const pickedPage = list.find((c) => c.id === selected)?.page ?? current;
  const step = (dir: 1 | -1) => {
    const c = stepComment(list, selected, current, dir);
    if (c) onPick(c);
  };
  return (
    <div className="cm-panel">
      <div className="cm-bar">
        <span className="cm-count" role="status">
          {scanning ? t.commentsScanning(state.done, state.total) : list.length ? t.commentsCount(commentCount(list)) : ""}
        </span>
        <button type="button" className="icon-btn" onClick={() => step(-1)} disabled={!list.length} aria-label={t.commentsPrev} title={t.commentsPrev}>
          <ChevronUp size={ICON.sm} />
        </button>
        <button type="button" className="icon-btn" onClick={() => step(1)} disabled={!list.length} aria-label={t.commentsNext} title={t.commentsNext}>
          <ChevronDown size={ICON.sm} />
        </button>
      </div>
      {list.length ? (
        <ul className="cm-list">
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
            {t.commentsEmpty}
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
