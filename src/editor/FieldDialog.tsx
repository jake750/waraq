import { useState } from "react";
import { useT } from "../i18n";
import { BACK_DIALOG, useBack } from "../shell/back";
import { parseOptions, type NewField, type NewFieldKind } from "./newFields";

const KINDS: NewFieldKind[] = ["text", "multiline", "check", "dropdown", "radio", "signature"];

/** Asks what a new form field is: its kind, its name, and a list's choices or a radio button's value. */
export default function FieldDialog({ value, onDone, onRemove, onCancel }: { value: NewField; onDone(f: NewField): void; onRemove(): void; onCancel(): void }) {
  const t = useT();
  useBack(true, onCancel, BACK_DIALOG);
  const [kind, setKind] = useState<NewFieldKind>(value.kind);
  const [name, setName] = useState(value.name);
  const [options, setOptions] = useState((value.options ?? []).join("\n"));
  const [choice, setChoice] = useState(value.choice ?? "");
  const opts = parseOptions(options);
  const ok = !!name.trim() && (kind !== "dropdown" || opts.length > 0);
  return (
    <>
      <div className="scrim" onClick={onCancel} />
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="field-title"
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onDone({ kind, name: name.trim(), ...(kind === "dropdown" ? { options: opts } : {}), ...(kind === "radio" && choice.trim() ? { choice: choice.trim() } : {}) });
        }}
      >
        <h2 id="field-title">{t.edFieldTitle}</h2>
        <label className="field">
          <span>{t.edFieldKind}</span>
          <select className="text-input" value={kind} onChange={(e) => setKind(e.target.value as NewFieldKind)}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t.edFieldKinds[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{kind === "radio" ? t.edFieldGroup : t.edFieldName}</span>
          <input className="text-input" dir="auto" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t.edFieldNameHint} />
        </label>
        {kind === "dropdown" && (
          <label className="field">
            <span>{t.edFieldOptions}</span>
            <textarea className="text-input" dir="auto" rows={3} value={options} onChange={(e) => setOptions(e.target.value)} placeholder={t.edFieldOptionsHint} />
          </label>
        )}
        {kind === "radio" && (
          <label className="field">
            <span>{t.edFieldChoice}</span>
            <input className="text-input" dir="auto" value={choice} onChange={(e) => setChoice(e.target.value)} placeholder={t.edFieldChoiceHint} />
          </label>
        )}
        {kind === "radio" && <p className="ed-muted">{t.edFieldRadioHint}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onRemove}>
            {t.edLinkRemove}
          </button>
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {t.cancel}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!ok}>
            {t.edLinkSave}
          </button>
        </div>
      </form>
    </>
  );
}
