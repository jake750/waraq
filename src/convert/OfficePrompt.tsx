import type { CSSProperties } from "react";
import { Download } from "lucide-react";
import { useT } from "../i18n";
import type { OfficePrompt } from "./useConvert";
import { ICON } from "../shell/icons";

type Props = { prompt: OfficePrompt; sizeMb: number; onDownload(): void; onBuiltIn(): void; onCancel(): void; onStop(): void };

/** Offered once per session before the first job that LibreOffice would do better (PC only). */
export default function OfficePromptDialog({ prompt, sizeMb, onDownload, onBuiltIn, onCancel, onStop }: Props) {
  const t = useT();
  const working = prompt.stage === "downloading" || prompt.stage === "installing";
  const mb = (b: number) => Math.round(b / 1e6);
  return (
    <>
      <div className="scrim" onClick={working ? undefined : onCancel} />
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="office-title"
        aria-describedby="office-body"
        onKeyDown={(e) => e.key === "Escape" && !working && onCancel()}
      >
        <div className="dialog-icon">
          <Download size={ICON.lg} />
        </div>
        <h2 id="office-title">{t.officeTitle}</h2>
        <p id="office-body">{t.officeBody(sizeMb)}</p>
        {prompt.stage === "downloading" && (
          <>
            <span
              className="job-progress"
              role="progressbar"
              aria-label={t.updProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={prompt.total ? Math.round((prompt.bytes / prompt.total) * 100) : undefined}
            >
              <span style={{ "--p": prompt.total ? Math.max(0.02, prompt.bytes / prompt.total) : 0.02 } as CSSProperties} />
            </span>
            <p className="dialog-status">{t.officeDownloading(mb(prompt.bytes), mb(prompt.total))}</p>
          </>
        )}
        {prompt.stage === "installing" && (
          <p className="dialog-status" role="status">
            {t.officeInstalling}
          </p>
        )}
        {prompt.stage === "failed" && (
          <p className="field-error" role="alert">
            {prompt.code && prompt.code !== "download-failed" && prompt.code !== "engine-failed" ? t.convertErrors[prompt.code] : t.officeFailed}
          </p>
        )}
        <div className="dialog-actions">
          {prompt.stage === "downloading" ? (
            <button type="button" className="btn btn-ghost" onClick={onStop}>
              {t.cancel}
            </button>
          ) : working ? null : (
            <>
              <button type="button" className="btn btn-ghost" onClick={onCancel}>
                {t.cancel}
              </button>
              <button type="button" className="btn btn-ghost" onClick={onBuiltIn}>
                {t.officeBuiltIn}
              </button>
              <button type="button" className="btn btn-primary" onClick={onDownload} autoFocus>
                {prompt.stage === "failed" ? t.updRetry : t.officeDownload}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
