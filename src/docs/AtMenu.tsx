// The menu "@" opens where it is typed: anything that can be put into the text, found by its name.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { MoreItem } from "../reader/MoreMenu";
import { ICON } from "../shell/icons";
import { matchWords } from "../text/fold";
import { useD } from "./words";

/** What was typed after an "@" that starts a word, up to the cursor; null when there is none. */
export function atQuery(before: string): string | null {
  const m = /(?:^|[\s([{«"،])@([^@\n]{0,24})$/u.exec(before);
  return m && !/^\s|\s{2}|\s\S*\s/.test(m[1]) ? m[1] : null;
}

export default function AtMenu({ editor, items }: { editor: Editor; items(): MoreItem[] }) {
  const d = useD();
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [shut, setShut] = useState(-1);
  const { selection } = editor.state;
  const { $from, empty } = selection;
  const query = empty && editor.isEditable && editor.isFocused && $from.parent.isTextblock && !$from.parent.type.spec.code ? atQuery($from.parent.textBetween(Math.max(0, $from.parentOffset - 30), $from.parentOffset, undefined, "\ufffc")) : null;
  const start = query === null ? -1 : $from.pos - query.length - 1;
  const found = query === null || shut === start ? [] : items().filter((i) => !query.trim() || matchWords(query, i.label));
  // "@" followed by words nothing is called: an address or a name being written.
  const open = query !== null && shut !== start && (found.length > 0 || query.length < 3);
  const shown = found.slice(0, 60);
  const now = Math.min(at, shown.length - 1);
  useEffect(() => setAt(0), [query]);
  useEffect(() => {
    if (query === null && shut !== -1) setShut(-1);
  }, [query, shut]);
  const run = (i: MoreItem) => {
    editor.chain().focus().deleteRange({ from: start, to: $from.pos }).run();
    i.run();
  };
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.key === "ArrowDown") setAt((now + 1) % Math.max(1, shown.length));
    else if (e.key === "ArrowUp") setAt((now + shown.length - 1) % Math.max(1, shown.length));
    else if ((e.key === "Enter" || e.key === "Tab") && shown[now]) run(shown[now]);
    else if (e.key === "Escape") setShut(start);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => !e.isComposing && keys.current(e);
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [open]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!open || !el) return;
    const c = editor.view.coordsAtPos(start);
    const rtl = document.dir === "rtl";
    const [bw, bh] = [el.offsetWidth, el.offsetHeight];
    el.style.left = `${Math.max(8, Math.min(innerWidth - bw - 8, rtl ? c.left - bw : c.left))}px`;
    el.style.top = `${c.bottom + 6 + bh > innerHeight - 8 ? Math.max(8, c.top - bh - 6) : c.bottom + 6}px`;
    el.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  });
  if (!open) return null;
  return (
    <div ref={box} className="w-pop dc-at" role="listbox" aria-label={d.at} onMouseDown={(e) => e.preventDefault()}>
      {shown.map((i, k) => {
        const Icon = i.icon;
        return (
          <div key={`${i.group}${i.label}`}>
            {k > 0 && i.group !== shown[k - 1].group && <div className="more-sep" role="separator" />}
            <button type="button" role="option" aria-selected={k === now} tabIndex={-1} className="more-item" onPointerMove={() => k !== now && setAt(k)} onClick={() => run(i)}>
              {Icon ? <Icon size={ICON.md} aria-hidden /> : <span className="more-icon-gap" aria-hidden />}
              <span className="more-label" dir="auto">
                {i.label}
              </span>
            </button>
          </div>
        );
      })}
      {!shown.length && <p className="settings-hint">{d.atNone}</p>}
    </div>
  );
}
