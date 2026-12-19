// The cards beside the page: comments with their replies, suggested edits, and a comment being written.

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { Check, MessageSquarePlus, Pencil, Trash2, Undo2, X } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import { newItemId } from "../write/library";
import { settle, suggestionsOf, type Suggestion } from "../write/review";
import { useW } from "../write/strings";
import type { Comment } from "./docs";
import { stackCards } from "./stack";
import { useD } from "./words";

/** Where the words of a comment start in the text, or -1. */
export function commentPos(editor: Editor, id: string): number {
  let at = -1;
  editor.state.doc.descendants((n, pos) => {
    if (at < 0 && n.marks.some((m) => m.type.name === "comment" && m.attrs.id === id)) at = pos;
    return at < 0;
  });
  return at;
}
const Btn = ({ label, icon: Icon, run }: { label: string; icon: typeof Check; run(): void }) => (
  <button type="button" className="icon-btn icon-btn-sm" onClick={run} aria-label={label} title={label}>
    <Icon size={ICON.sm} />
  </button>
);

/** A few words to write: Enter sends, Shift+Enter starts a line. */
export function Compose({ label, ok, value = "", auto, onSend, onCancel }: { label: string; ok: string; value?: string; auto?: boolean; onSend(v: string): void; onCancel?(): void }) {
  const d = useD();
  const [v, setV] = useState(value);
  const send = () => {
    if (!v.trim()) return;
    onSend(v.trim());
    setV("");
  };
  return (
    <form
      className="dc-compose"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <textarea
        rows={1}
        autoFocus={auto}
        dir={v ? "auto" : undefined}
        value={v}
        placeholder={label}
        aria-label={label}
        onChange={(e) => {
          setV(e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = `${e.target.scrollHeight + 2}px`;
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          } else if (e.key === "Escape") onCancel?.();
        }}
      />
      {(v.trim() || onCancel) && (
        <div className="w-actions">
          {onCancel && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>
              {d.cancel}
            </button>
          )}
          <button className="btn btn-sm btn-primary" disabled={!v.trim()}>
            {ok}
          </button>
        </div>
      )}
    </form>
  );
}

type CardProps = { editor: Editor; comments: Comment[]; onSet(c: Comment[]): void };
/** One comment: its words, its replies, and what can be done with it. */
export function CommentCard({ editor, comment: c, comments, onSet, open = true, quote, onGo }: CardProps & { comment: Comment; open?: boolean; quote?: boolean; onGo?(): void }) {
  const t = useT();
  const w = useW();
  const d = useD();
  const [editing, setEditing] = useState(false);
  const put = (p: Partial<Comment>) => onSet(comments.map((x) => (x.id === c.id ? { ...x, ...p } : x)));
  const when = (at: number) => <time>{new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(at)}</time>;
  return (
    <>
      {quote && (
        <button type="button" className="dc-quote" dir="auto" onClick={onGo}>
          {c.quote}
        </button>
      )}
      {editing ? <Compose label={w.commentLabel} ok={w.save} value={c.text} auto onSend={(text) => (put({ text }), setEditing(false))} onCancel={() => setEditing(false)} /> : <p dir="auto">{c.text}</p>}
      {c.replies?.map((r) => (
        <div key={r.id} className="dc-reply">
          <p dir="auto">{r.text}</p>
          <footer>
            {when(r.at)}
            <span className="w-grow" />
            {open && <Btn label={w.remove} icon={X} run={() => put({ replies: c.replies!.filter((x) => x.id !== r.id) })} />}
          </footer>
        </div>
      ))}
      <footer>
        {when(c.at)}
        <span className="w-grow" />
        <Btn label={c.done ? w.commentReopen : w.commentDone} icon={c.done ? Undo2 : Check} run={() => put({ done: !c.done })} />
        {open && <Btn label={w.commentEdit} icon={Pencil} run={() => setEditing(true)} />}
        {open && (
          <Btn
            label={w.remove}
            icon={Trash2}
            run={() => {
              editor.commands.unsetComment(c.id);
              onSet(comments.filter((x) => x.id !== c.id));
            }}
          />
        )}
      </footer>
      {open && !c.done && !editing && <Compose label={d.replyAdd} ok={d.reply} onSend={(text) => put({ replies: [...(c.replies ?? []), { id: newItemId(), text, at: Date.now() }] })} />}
    </>
  );
}

export function SuggestionCard({ editor, s }: { editor: Editor; s: Suggestion }) {
  const t = useT();
  const d = useD();
  const show = (x: string) => (x.length > 140 ? `${x.slice(0, 140)}…` : x);
  return (
    <>
      <p>
        <strong>{s.added && s.removed ? d.replaced : s.added ? d.added : d.removed}:</strong> {s.removed && <del dir="auto">{show(s.removed)}</del>} {s.added && s.removed && d.withWord} {s.added && <ins dir="auto">{show(s.added)}</ins>}
      </p>
      <footer>
        <time>{new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(s.at)}</time>
        <span className="w-grow" />
        <Btn label={d.accept} icon={Check} run={() => settle(editor, s.id, true)} />
        <Btn label={d.refuse} icon={X} run={() => settle(editor, s.id, false)} />
      </footer>
    </>
  );
}

export type Draft = { from: number; to: number; quote: string };
type Card = { id: string; y: number; body: ReactNode; pos: number };

/** Cards level with their words. `zoom` and `pages` move them, so the caller passes them in. */
export function Rail({ editor, comments, draft, onDraft, onSet, onComment }: CardProps & { draft: Draft | null; onDraft(d: Draft | null): void; onComment(text: string, d: Draft): void }) {
  const w = useW();
  const d = useD();
  const rail = useRef<HTMLDivElement>(null);
  const [tops, setTops] = useState<Record<string, number>>({});
  const { $from, empty, from, to } = editor.state.selection;
  const marks = [...$from.marks(), ...($from.nodeAfter?.marks ?? [])];
  const here = marks.find((m) => m.type.name === "comment") ?? marks.find((m) => m.type.name === "insertion" || m.type.name === "deletion");
  const now = draft ? "draft" : (here?.attrs.id as string | undefined);
  const doc = editor.state.doc;
  const places = new Map<string, number>();
  doc.descendants((n, pos) => {
    for (const m of n.marks) if (m.type.name === "comment" && !places.has(m.attrs.id)) places.set(m.attrs.id, pos);
  });
  const cards: Card[] = [
    ...comments.filter((c) => !c.done && places.has(c.id)).map((c) => ({ id: c.id, pos: places.get(c.id)!, y: 0, body: <CommentCard editor={editor} comment={c} comments={comments} onSet={onSet} open={now === c.id} /> })),
    ...suggestionsOf(doc).map((s) => ({ id: s.id, pos: s.pos, y: 0, body: <SuggestionCard editor={editor} s={s} /> })),
    ...(draft ? [{ id: "draft", pos: draft.from, y: 0, body: <Compose label={d.commentNew} ok={w.comment} auto onSend={(v) => onComment(v, draft)} onCancel={() => onDraft(null)} /> }] : []),
  ].sort((a, b) => a.pos - b.pos);
  // After every render: the words move with each edit. It stops by itself once nothing moved.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el) return;
    const base = el.getBoundingClientRect().top;
    const y = (pos: number) => {
      try {
        return editor.view.coordsAtPos(Math.min(pos + 1, doc.content.size)).top - base;
      } catch {
        return 0;
      }
    };
    const items = cards.map((c) => ({ y: Math.max(0, y(c.pos)), h: (el.querySelector(`[data-card="${CSS.escape(c.id)}"]`) as HTMLElement | null)?.offsetHeight ?? 0 }));
    const at = stackCards(items, cards.findIndex((c) => c.id === now));
    const next: Record<string, number> = Object.fromEntries(cards.map((c, i) => [c.id, Math.round(at[i])]));
    if (!empty && !draft && editor.isEditable) next.add = Math.max(0, Math.round(y(from)));
    const keys = Object.keys(next);
    if (keys.length !== Object.keys(tops).length || keys.some((k) => tops[k] !== next[k])) setTops(next);
  });
  return (
    <div className="dc-rail" ref={rail}>
      {now && <style>{`.rt [data-comment="${CSS.escape(now)}"] { background: var(--comment-now); }`}</style>}
      {tops.add !== undefined && !empty && !draft && (
        <button type="button" className="icon-btn dc-addnote" style={{ transform: `translateY(${tops.add}px)` }} onMouseDown={(e) => e.preventDefault()} onClick={() => onDraft({ from, to, quote: doc.textBetween(from, to, " ").slice(0, 200) })} aria-label={w.comment} title={w.comment}>
          <MessageSquarePlus size={ICON.md} />
        </button>
      )}
      {cards.map((c) => (
        <article
          key={c.id}
          data-card={c.id}
          data-now={c.id === now ? "" : undefined}
          className="dc-note"
          style={{ transform: `translateY(${tops[c.id] ?? 0}px)`, opacity: tops[c.id] === undefined ? 0 : undefined }}
          onClick={(e) => !(e.target as HTMLElement).closest("button,textarea") && c.id !== now && editor.commands.setTextSelection(c.pos + 1)}
        >
          {c.body}
        </article>
      ))}
    </div>
  );
}
