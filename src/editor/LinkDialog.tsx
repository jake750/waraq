import { useState } from "react";
import { useT } from "../i18n";
import { BACK_DIALOG, useBack } from "../shell/back";
import { linkText, parseLinkTarget, type LinkTarget } from "./marks";

/** Asks where a link area goes: a page of this file or a web or mail address. */
export default function LinkDialog({ value, pages, onDone, onRemove, onCancel }: { value: LinkTarget; pages: number; onDone(l: LinkTarget): void; onRemove(): void; onCancel(): void }) {
  const t = useT();
  useBack(true, onCancel, BACK_DIALOG);
  const [text, setText] = useState(linkText(value));
  const [bad, setBad] = useState(false);
  const submit = () => {
    const l = parseLinkTarget(text, pages);
    if (l) onDone(l);
    else setBad(true);
  };
  return (
    <>
      <div className="scrim" onClick={onCancel} />
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="link-title"
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 id="link-title">{t.edLinkTitle}</h2>
        <p className="ed-muted">{t.edLinkHint(pages)}</p>
        <input
          className="text-input"
          dir="ltr"
          autoFocus
          inputMode="url"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setBad(false);
          }}
          placeholder={t.edLinkPlaceholder}
          aria-label={t.edLinkTitle}
          aria-invalid={bad}
        />
        {bad && <p className="field-error" role="alert">{t.edLinkBad(pages)}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onRemove}>
            {t.edLinkRemove}
          </button>
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {t.cancel}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
            {t.edLinkSave}
          </button>
        </div>
      </form>
    </>
  );
}
