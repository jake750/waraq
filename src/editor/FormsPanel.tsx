import { useEffect, useRef } from "react";
import { Download, Eraser, Upload, UserPen } from "lucide-react";
import { ICON } from "../shell/icons";
import { useT } from "../i18n";
import type { Field, FieldValue } from "./forms";
import { suggestionsFor, type FormMemory } from "./formMemory";

type Props = {
  fields: Field[];
  values: Record<string, FieldValue>;
  onChange(name: string, v: FieldValue): void;
  onPage(page: number): void;
  onClose(): void;
  /** A field tapped on the page; a new object each tap, so tapping the same field again refocuses it. */
  focus?: { name: string } | null;
  /** Saves the answers as an XFDF file, and fills the form from one. */
  onExport?(): void;
  onImport?(xml: string): void;
  /** Answers remembered on this device: suggested in their fields, and filling the empty ones. */
  memory?: FormMemory;
  onQuickFill?(): void;
  onForget?(): void;
  /** Empties every field (the editor offers Undo). */
  onClearAll?(): void;
};

/** Every fillable field of the PDF, in a side panel (a bottom sheet on phones). */
export default function FormsPanel({ fields, values, onChange, onPage, onClose, focus, onExport, onImport, memory = {}, onQuickFill, onForget, onClearAll }: Props) {
  const t = useT();
  const file = useRef<HTMLInputElement>(null);
  const importFile = async (f: File | undefined) => f && onImport?.(await f.text());
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`fld-${focus.name}`) as HTMLInputElement | null;
    if (!el) return;
    el.scrollIntoView({ block: "nearest" });
    el.focus({ preventScroll: true });
  }, [focus]);
  const val = (f: Field) => (f.name in values ? values[f.name] : f.value);
  return (
    <aside className="ed-forms" aria-label={t.edForms}>
      <div className="sheet-handle phone-only" />
      <header className="ed-forms-head">
        <h2>{t.edForms}</h2>
        <span className="ed-forms-acts">
          {onQuickFill && (
            <button className="icon-btn" onClick={onQuickFill} disabled={!Object.keys(memory).length} title={t.edFormsQuickFill} aria-label={t.edFormsQuickFill}>
              <UserPen size={ICON.sm} />
            </button>
          )}
          {onClearAll && (
            <button className="icon-btn" onClick={onClearAll} title={t.edFormsClear} aria-label={t.edFormsClear}>
              <Eraser size={ICON.sm} />
            </button>
          )}
          {onImport && (
            <>
              <input ref={file} type="file" accept=".xfdf,.xml,application/vnd.adobe.xfdf,text/xml" hidden onChange={(e) => importFile(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
              <button className="icon-btn" onClick={() => file.current?.click()} title={t.edFormsImport} aria-label={t.edFormsImport}>
                <Upload size={ICON.sm} />
              </button>
            </>
          )}
          {onExport && (
            <button className="icon-btn" onClick={onExport} title={t.edFormsExport} aria-label={t.edFormsExport}>
              <Download size={ICON.sm} />
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            {t.edDone}
          </button>
        </span>
      </header>
      <div className="ed-forms-body">
        {fields.map((f, i) => {
          const v = val(f);
          const id = `fld-${f.name}`;
          const said = f.kind === "text" && !f.readOnly ? suggestionsFor(memory, f.name) : [];
          const list = said.length ? `fld-said-${i}` : undefined;
          const label = (
            <span className="ed-field-label">
              <bdi>{f.name}</bdi>
              {f.calc && <span className="ed-field-calc">{t.edFieldCalculated}</span>}
              <button type="button" className="ed-field-page" onClick={() => onPage(f.page)}>
                {t.pageN(f.page + 1)}
              </button>
            </span>
          );
          if (f.kind === "check")
            return (
              <label key={f.name} className="check ed-field">
                <input id={`fld-${f.name}`} type="checkbox" checked={!!v} disabled={f.readOnly} onChange={(e) => onChange(f.name, e.target.checked)} />
                {label}
              </label>
            );
          return (
            <div key={f.name} className="ed-field">
              <label htmlFor={id}>{label}</label>
              {f.kind === "text" &&
                (f.multiline ? (
                  <textarea id={id} dir="auto" rows={3} maxLength={f.maxLength} value={String(v)} readOnly={f.readOnly} onChange={(e) => onChange(f.name, e.target.value)} />
                ) : (
                  <input id={id} dir="auto" list={list} autoComplete="off" maxLength={f.maxLength} value={String(v)} readOnly={f.readOnly || !!f.calc} onChange={(e) => onChange(f.name, e.target.value)} />
                ))}
              {list && (
                <datalist id={list}>
                  {said.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              )}
              {(f.kind === "dropdown" || f.kind === "radio") && (
                <select id={id} dir="auto" value={String(v)} disabled={f.readOnly} onChange={(e) => onChange(f.name, e.target.value)}>
                  <option value="">—</option>
                  {f.options?.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              )}
              {f.kind === "list" && (
                <select
                  id={id}
                  multiple
                  dir="auto"
                  value={Array.isArray(v) ? v : []}
                  disabled={f.readOnly}
                  onChange={(e) => onChange(f.name, [...e.target.selectedOptions].map((o) => o.value))}
                >
                  {f.options?.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
        {onForget && Object.keys(memory).length > 0 && (
          <p className="settings-hint ed-forms-memory">
            {t.edFormsMemory}{" "}
            <button type="button" className="link-btn" onClick={onForget}>
              {t.edFormsForget}
            </button>
          </p>
        )}
      </div>
    </aside>
  );
}
