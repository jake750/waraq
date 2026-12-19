// The editor's larger sheets: table options, versions with what changed, comparing, and sources.

import { useEffect, useMemo, useRef, useState } from "react";
import { getSchema } from "@tiptap/core";
import { DOMSerializer, Node as PMNode } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import { Trash2 } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import { plainOf, richExtensions, type Rich } from "../write/engine";
import { newItemId } from "../write/library";
import { BorderPick } from "../write/PictureSheet";
import { useW } from "../write/strings";
import type { Version } from "../write/versions";
import WSheet from "../write/WSheet";
import { CITE_STYLES, entry, inText, sortSources, type CiteStyle, type Source } from "./cite";
import { compareDocs } from "./compare";
import type { DocMeta } from "./docs";
import { ColorPick } from "./DocParts";
import { setCells, tableAt } from "./typing";
import { useD } from "./words";

export function TableSheet({ editor, show, onClose }: { editor: Editor; show: boolean; onClose(): void }) {
  const w = useW();
  const d = useD();
  const [all, setAll] = useState(true);
  const cell = { ...editor.getAttributes("tableCell"), ...editor.getAttributes("tableHeader") };
  const row = tableAt(editor) ? editor.getAttributes("tableRow") : {};
  const set = (attrs: Record<string, unknown>) => setCells(editor, attrs, all);
  return (
    <WSheet show={show} title={d.tableOptions} onClose={onClose}>
      {show && (
        <>
          <div className="pref">
            <span className="field-label">{d.applyTo}</span>
            <div className="segmented" role="group" aria-label={d.applyTo}>
              {([true, false] as const).map((v) => (
                <button key={String(v)} type="button" aria-pressed={all === v} onClick={() => setAll(v)}>
                  {v ? d.applyTable : d.applyCells}
                </button>
              ))}
            </div>
          </div>
          <BorderPick value={cell.line ?? "1 #999999"} onSet={(line) => set({ line })} />
          <div className="pref">
            <span className="field-label">{d.valign}</span>
            <div className="segmented" role="group" aria-label={d.valign}>
              {(["top", "middle", "bottom"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={(cell.valign ?? "top") === v} onClick={() => set({ valign: v === "top" ? null : v })}>
                  {d.valigns[v]}
                </button>
              ))}
            </div>
          </div>
          <div className="dc-nums">
            <label className="dc-num">
              {d.pad}
              <input type="number" className="num-input" min={0} max={40} defaultValue={cell.pad ?? ""} placeholder="4" onChange={(e) => set({ pad: e.target.value === "" ? null : Math.min(40, Math.max(0, Number(e.target.value))) })} />
            </label>
            <label className="dc-num">
              {d.rowHeight}
              <input type="number" className="num-input" min={0} max={600} defaultValue={row.height ?? ""} placeholder="0" onChange={(e) => setCells(editor, { height: Math.min(600, Math.max(0, Number(e.target.value))) || null }, all, true)} />
            </label>
          </div>
          <span className="field-label">{w.cellFill}</span>
          <ColorPick value={(cell.fill as string | null) ?? null} none={w.none} onPick={(fill) => set({ fill })} />
          <div className="w-actions">
            <button type="button" className="btn btn-primary" onClick={onClose}>
              {w.done}
            </button>
          </div>
        </>
      )}
    </WSheet>
  );
}

/** A text drawn to be read, its suggested edits coloured. */
function Reading({ doc }: { doc: Rich }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const schema = getSchema(richExtensions());
    box.current?.replaceChildren(DOMSerializer.fromSchema(schema).serializeFragment(PMNode.fromJSON(schema, doc).content));
    for (const p of box.current?.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,td,th") ?? []) p.setAttribute("dir", "auto");
    box.current?.querySelector("ins,del")?.scrollIntoView({ block: "center" });
  }, [doc]);
  return <div className="rt dc-reading" ref={box} inert />;
}

export function DocVersions({ show, load, now, onPick, onClose }: { show: boolean; load(): Promise<Version[]>; now(): Rich; onPick(v: Version): void; onClose(): void }) {
  const t = useT();
  const w = useW();
  const d = useD();
  const [list, setList] = useState<Version[] | null>(null);
  const [at, setAt] = useState(0);
  const [marks, setMarks] = useState(true);
  const [cur, setCur] = useState<Rich | null>(null);
  const read = useRef({ load, now });
  read.current = { load, now };
  useEffect(() => {
    if (!show) return;
    setAt(0);
    setCur(read.current.now());
    read.current.load().then(setList, () => setList([]));
  }, [show]);
  const v = list?.[at];
  // What was written after this version: the next newer one (or the text as it is now) against it.
  const next = at ? list?.[at - 1]?.doc : cur;
  const diff = useMemo(() => (v && next ? compareDocs(v.doc, next) : null), [v, next]);
  const when = (x: number) => new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(x);
  return (
    <WSheet show={show} title={w.versions} onClose={onClose} wide>
      {list?.length === 0 && <p className="settings-hint">{w.versionsNone}</p>}
      {v && (
        <div className="dc-versions">
          <ul>
            {list!.map((x, i) => (
              <li key={x.at}>
                <button type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
                  <strong dir="auto">{x.name ?? when(x.at)}</strong>
                  <small dir="auto">{x.name ? when(x.at) : plainOf(x.doc).slice(0, 60) || w.empty}</small>
                </button>
              </li>
            ))}
          </ul>
          <div>
            <Reading doc={marks && diff ? diff.doc : v.doc} />
            <label className="check">
              <input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} />
              {d.changesShown} · {diff ? d.changes(diff.changes) : ""}
            </label>
          </div>
        </div>
      )}
      {v && (
        <div className="w-actions">
          <button type="button" className="btn btn-primary" onClick={() => onPick(v)}>
            {w.restore}
          </button>
        </div>
      )}
    </WSheet>
  );
}

export function CompareSheet({ show, docs, onPick, onClose }: { show: boolean; docs: DocMeta[]; onPick(m: DocMeta): void; onClose(): void }) {
  const w = useW();
  const d = useD();
  return (
    <WSheet show={show} title={d.compare} onClose={onClose}>
      <p className="settings-hint">{docs.length ? d.compareHint : d.compareNone}</p>
      <div className="dc-outline">
        {docs.map((m) => (
          <button key={m.id} type="button" dir="auto" onClick={() => onPick(m)}>
            {m.title || m.text.split("\n")[0]?.slice(0, 60) || w.untitled}
          </button>
        ))}
      </div>
    </WSheet>
  );
}

const BLANK: Omit<Source, "id"> = { kind: "book", author: "", title: "", year: "", in: "", url: "" };
export function CiteSheet({ show, editor, sources, style, onSet, onStyle, onClose }: { show: boolean; editor: Editor; sources: Source[]; style: CiteStyle; onSet(s: Source[]): void; onStyle(s: CiteStyle): void; onClose(): void }) {
  const w = useW();
  const d = useD();
  const [form, setForm] = useState<Omit<Source, "id"> | null>(null);
  const line = (s: Source) => entry(s, style).map((p, i) => (p.italic ? <em key={i}>{p.text}</em> : <span key={i}>{p.text}</span>));
  const listAll = () => {
    const words = plainOf(editor.getJSON());
    onClose();
    const rows = sortSources(sources).map((s) => ({ type: "paragraph", attrs: { indent: 1, firstLine: -2 }, content: entry(s, style).map((p) => ({ type: "text", text: p.text, ...(p.italic ? { marks: [{ type: "italic" }] } : {}) })) }));
    const ar = /[\u0600-\u06ff]/.test(words || sources[0]?.title || "");
    editor
      .chain()
      .focus("end")
      .insertContent([{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: ar ? "المراجع" : "References" }] }, ...rows])
      .run();
  };
  return (
    <WSheet show={show} title={d.cite} onClose={onClose}>
      <div className="pref">
        <span className="field-label">{d.citeStyle}</span>
        <div className="segmented" role="group" aria-label={d.citeStyle}>
          {CITE_STYLES.map((s) => (
            <button key={s.id} type="button" aria-pressed={style === s.id} onClick={() => onStyle(s.id)}>
              {s.name}
            </button>
          ))}
        </div>
      </div>
      {!sources.length && !form && <p className="settings-hint">{d.citeNone}</p>}
      <ul className="dc-comments">
        {sortSources(sources).map((s) => (
          <li key={s.id}>
            <p dir="auto">{line(s)}</p>
            <footer>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => (onClose(), editor.chain().focus().insertContent(inText(s, style)).run())}>
                {d.citeHere}
              </button>
              <span className="w-grow" />
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => onSet(sources.filter((x) => x.id !== s.id))} aria-label={`${w.remove}: ${s.title}`} title={w.remove}>
                <Trash2 size={ICON.sm} />
              </button>
            </footer>
          </li>
        ))}
      </ul>
      {form ? (
        <form
          className="w-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!form.title.trim()) return;
            onSet([...sources, { ...form, id: newItemId() }]);
            setForm(null);
          }}
        >
          <div className="segmented" role="group" aria-label={d.citeAdd}>
            {(["book", "article", "web"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => setForm({ ...form, kind: k })}>
                {d.citeKinds[k]}
              </button>
            ))}
          </div>
          {(["title", "author", "year", "in", "url"] as const)
            .filter((k) => k !== "url" || form.kind !== "book")
            .map((k) => (
              <label key={k} className="field">
                <span className="field-label">{d.citeFields[k]}</span>
                <input className="text-input" autoFocus={k === "title"} dir={k === "url" ? "ltr" : form[k] ? "auto" : undefined} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              </label>
            ))}
          <div className="w-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>
              {d.cancel}
            </button>
            <button className="btn btn-primary" disabled={!form.title.trim()}>
              {w.add}
            </button>
          </div>
        </form>
      ) : (
        <div className="w-actions">
          {sources.length > 0 && (
            <button type="button" className="btn btn-ghost" onClick={listAll}>
              {d.citeList}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setForm(BLANK)}>
            {d.citeAdd}
          </button>
        </div>
      )}
    </WSheet>
  );
}
