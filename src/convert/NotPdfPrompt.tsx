import { FileText } from "lucide-react";
import { useT } from "../i18n";
import { BACK_DIALOG, useBack } from "../shell/back";
import { ICON } from "../shell/icons";

type Props = { name: string; busy: boolean; progress?: number; canOpen: boolean; onConvert(): void; onOpen(): void; onCancel(): void };

/** A non-PDF was opened: convert it (Convert screen) or read it as a temporary PDF. */
export default function NotPdfPrompt({ name, busy, progress, canOpen, onConvert, onOpen, onCancel }: Props) {
  const t = useT();
  // Back and Escape cancel, even while preparing (that stops the conversion).
  useBack(true, onCancel, BACK_DIALOG);
  return (
    <>
      <div className="scrim" onClick={busy ? undefined : onCancel} />
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="notpdf-title" aria-describedby="notpdf-body" onKeyDown={(e) => e.key === "Escape" && onCancel()}>
        <div className="dialog-icon">
          <FileText size={ICON.lg} />
        </div>
        <h2 id="notpdf-title">{t.notPdfTitle}</h2>
        <p dir="auto" className="clamp" title={name} id="notpdf-body">
          {t.notPdfBody(name)}
        </p>
        {busy && (
          <p className="dialog-status" role="status">
            {t.preparing}
            {progress ? ` ${Math.round(progress * 100)}%` : ""}
          </p>
        )}
        {/* Converting is what most people want for a document, so it is the main action. */}
        <div className="dialog-actions stack">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {t.cancel}
          </button>
          {canOpen && (
            <button type="button" className="btn btn-ghost" onClick={onOpen} disabled={busy} aria-busy={busy}>
              {t.notPdfOpen}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onConvert} disabled={busy} autoFocus>
            {t.notPdfConvert}
          </button>
        </div>
      </div>
    </>
  );
}
