import { AlertCircle, ArrowDown, ArrowRight, ArrowUp, Check, ClipboardCopy, Download, ExternalLink, LockKeyholeOpen, FileText, FolderOpen, Image as ImageIcon, Layers, Plus, RotateCcw, Share2, X } from "lucide-react";
import { useWakeLock } from "../ui/wakeLock";
import { useT } from "../i18n";
import { isAndroid, isMac } from "../platform";
import { pickFiles } from "../files/docRef";
import { TARGET_MIME as MIME, targetsFor, type Target } from "./formats";
import { officeCancel, openOutput, pickFolder, revealOutput, shareOutput } from "./native";
import { finished as isFinished, folderLabel, queueSummary, sharedFolder, type Job, type Saved } from "./queue";
import { copyText } from "../ui/clipboard";
import { skippedText, type ConvertApi } from "./useConvert";
import OfficePromptDialog from "./OfficePrompt";
import Presence, { EXIT_MS } from "../ui/Presence";
import { loadPaper, PAPERS, savePaper, saveTarget, type Paper } from "../prefs";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import "./convert.css";
import { ICON } from "../shell/icons";
import ScreenHeader from "../shell/ScreenHeader";
import FileName from "../ui/FileName";

const LABEL: Record<Target, string> = { pdf: "PDF", docx: "DOCX", txt: "TXT", md: "Markdown", html: "HTML", odt: "ODT", epub: "EPUB", png: "PNG", jpg: "JPG", tiff: "TIFF", xlsx: "Excel", csv: "CSV" };
const ALL_TARGETS: Target[] = ["pdf", "docx", "xlsx", "csv", "odt", "epub", "txt", "md", "html", "png", "jpg", "tiff"];
const IMAGE = ["png", "jpg", "webp"];

type Props = {
  api: ConvertApi;
  dragOver: boolean;
  onToast(msg: string, undo?: () => void): void;
  onOpenPdf(output: Saved): void;
  /** Opens the Password tool, for a PDF that can't be converted while it has a password. */
  onUnlock?(): void;
};

export default function ConvertScreen({ api, dragOver, onToast, onOpenPdf, onUnlock }: Props) {
  const t = useT();
  const [paper, setPaper] = useState<Paper>(loadPaper);
  const android = isAndroid();
  const platform = android ? "android" : "desktop";
  const { queue } = api;
  const waiting = queue.jobs.filter((j) => j.state === "queued");
  const doneOutputs = queue.jobs.flatMap((j) => (j.state === "done" && j.output && !j.output.uri ? [j.output] : []));
  const busy = queue.running || queue.jobs.some((j) => j.state === "running");
  // A long batch shouldn't stop because the screen went dark.
  useWakeLock(busy);
  // Ctrl+Enter starts the batch from anywhere on the screen (a dialog open over it keeps the keys).
  const startKey = useRef<() => void>(() => {});
  startKey.current = () => !busy && !api.prompt && waiting.length > 0 && api.start();
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      startKey.current();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  const waitingImages = waiting.filter((j) => IMAGE.includes(j.fmt) && j.inputs.length === 1).length;
  const allTargets = ALL_TARGETS.filter((tg) => waiting.some((j) => targetsFor(j.fmt, platform).includes(tg)));
  const finished = queue.jobs.some(isFinished);
  const failed = queue.jobs.filter((j) => j.state === "error");

  const addFiles = async () => {
    const refs = await pickFiles(true).catch(() => []);
    if (!refs.length) return;
    const skipped = await api.add(refs);
    if (skipped.length) onToast(skippedText(t, skipped));
  };

  const chooseFolder = async () => {
    const dir = await pickFolder().catch(() => null);
    if (dir) api.setSaveMode({ kind: "folder", dir });
  };

  return (
    <div className="convert">
      <div className="convert-inner">
        <ScreenHeader
          title={t.convertTitle}
          sub={t.convertSub}
          actions={
            queue.jobs.length > 0 && (
              <button className="btn btn-ghost convert-add" onClick={addFiles} aria-label={t.addFiles} title={t.addFiles}>
                <Plus size={ICON.md} />
                <span className="convert-add-label">{t.addFiles}</span>
              </button>
            )
          }
        />

        {queue.jobs.length === 0 ? (
          <section className={`dropzone fold${dragOver ? " over" : ""}`}>
            <div className="dropzone-icon">
              <Layers size={ICON.xl} />
            </div>
            {/* Android has no drag and drop: don't invite it. */}
            <h2 className="dropzone-title" key={dragOver ? "drop" : "title"}>{dragOver ? t.dropHere : android ? t.convertEmptyPhone : t.convertEmpty}</h2>
            <ul className="format-groups">
              {(
                [
                  [t.fmtDocs, "DOCX · DOC · ODT · RTF · TXT · MD"],
                  [t.fmtWeb, "HTML · EPUB"],
                  [t.fmtPdf, "PDF"],
                  [t.fmtImages, "PNG · JPG · WEBP"],
                  // LibreOffice turns these into PDF, on the PC only.
                  ...(android ? [] : ([[t.fmtSheets, "XLSX · XLS · ODS · PPTX · PPT · ODP"]] as const)),
                ] as const
              ).map(([name, exts]) => (
                <li key={name}>
                  <strong>{name}</strong>
                  <span dir="ltr">{exts}</span>
                </li>
              ))}
            </ul>
            <button className="btn btn-primary btn-lg" onClick={addFiles}>
              {t.addFiles}
            </button>
          </section>
        ) : (
          <>
            <div className="convert-bar">
              {allTargets.length > 0 && (
                <label className="convert-select">
                  <span>{t.convertAllTo}</span>
                  <select value="" onChange={(e) => e.target.value && api.setAll(e.target.value as Target)}>
                    <option value="">{t.chooseFormat}</option>
                    {allTargets.map((tg) => (
                      <option key={tg} value={tg}>
                        {LABEL[tg]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {/* Paper only shapes files that become PDFs: hidden when nothing waiting does. */}
              {waiting.some((j) => j.target === "pdf") && (
              <label className="convert-select">
                <span>{t.paper}</span>
                <select
                  value={paper}
                  onChange={(e) => {
                    const v = e.target.value as Paper;
                    setPaper(v);
                    savePaper(v);
                  }}
                >
                  {PAPERS.map((p) => (
                    <option key={p} value={p}>
                      {t.paperName[p]}
                    </option>
                  ))}
                </select>
              </label>
              )}
              {waitingImages >= 2 && (
                <button className="btn btn-ghost" onClick={() => api.dispatch({ type: "combineImages" })}>
                  <ImageIcon size={ICON.sm} />
                  {t.combineImages}
                </button>
              )}
              {android ? (
                <span className="convert-note">{t.savedToDownloads}</span>
              ) : (
                <label className="convert-select">
                  <span>{t.saveTo}</span>
                  {/* The chosen folder shows by its name (its full path on hover); "Choose another folder…"
                      picks a new one, which choosing the selected option again could never do. */}
                  <select
                    value={api.saveMode.kind === "folder" ? "folder" : "beside"}
                    title={api.saveMode.kind === "folder" ? api.saveMode.dir : undefined}
                    onChange={(e) => (e.target.value === "beside" ? api.setSaveMode({ kind: "beside" }) : chooseFolder())}
                  >
                    <option value="beside">{t.saveBeside}</option>
                    {api.saveMode.kind === "folder" ? (
                      <>
                        <option value="folder">{folderLabel(api.saveMode.dir)}</option>
                        <option value="pick">{t.saveFolderOther}</option>
                      </>
                    ) : (
                      <option value="folder">{t.saveFolder}</option>
                    )}
                  </select>
                </label>
              )}
            </div>

            {/* Once something has finished: where the batch stands, in one line (read out as it changes). */}
            {(() => {
              const s = queueSummary(queue.jobs);
              return (
                <p className="convert-summary" role="status">
                  {s.done + s.failed > 0 ? t.convertSummary(s.done, s.failed, s.left) : ""}
                </p>
              );
            })()}
            <ul className="job-list">
              {queue.jobs.map((j) => (
                <JobRow key={j.id} job={j} api={api} platform={platform} onToast={onToast} onOpenPdf={onOpenPdf} onUnlock={onUnlock} />
              ))}
            </ul>

            <div className="convert-actions">
              {/* Several results in one folder: one button shows them all there (PC). */}
              {!isAndroid() && doneOutputs.length >= 2 && sharedFolder(doneOutputs.map((o) => o.path)) && (
                <button className="btn btn-ghost" onClick={() => revealOutput(doneOutputs[0]).catch(() => onToast(t.actionFailed))}>
                  <FolderOpen size={ICON.sm} />
                  {t.showAllInFolder}
                </button>
              )}
              {failed.length >= 2 && !busy && (
                <button className="btn btn-ghost" onClick={() => failed.forEach((j) => api.dispatch({ type: "retry", id: j.id }))}>
                  <RotateCcw size={ICON.sm} />
                  {t.retryAll}
                </button>
              )}
              {finished && (
                <button className="btn btn-ghost btn-quiet" onClick={() => {
                    const gone = queue.jobs.filter(isFinished);
                    api.dispatch({ type: "clearFinished" });
                    onToast(t.clearedFinished(gone.length), () => api.dispatch({ type: "restore", jobs: gone }));
                  }}>
                  {t.clearFinished}
                </button>
              )}
              {busy ? (
                <button className="btn btn-ghost danger" onClick={api.stopAll}>
                  {t.stop}
                </button>
              ) : (
                <button className="btn btn-primary" disabled={waiting.length === 0} onClick={api.start} aria-keyshortcuts="Control+Enter" title={`${isMac() ? "⌘" : "Ctrl+"}Enter`}>
                  {t.startConvert}
                  {waiting.length > 1 ? ` (${waiting.length})` : ""}
                </button>
              )}
            </div>
          </>
        )}
      </div>
      <Presence show={!!api.prompt} modal>
      {api.prompt && (
        <OfficePromptDialog
          prompt={api.prompt}
          sizeMb={Math.round((api.office?.downloadBytes ?? 0) / 1e6)}
          onDownload={api.downloadOffice}
          onBuiltIn={api.chooseBuiltIn}
          onCancel={api.closePrompt}
          onStop={() => officeCancel("install")}
        />
      )}
      </Presence>
    </div>
  );
}

function JobRow({
  job,
  api,
  platform,
  onToast,
  onOpenPdf,
  onUnlock,
}: {
  job: Job;
  api: ConvertApi;
  platform: "desktop" | "android";
  onToast(m: string): void;
  onOpenPdf(output: Saved): void;
  onUnlock?(): void;
}) {
  const t = useT();
  const targets = targetsFor(job.fmt, platform);
  const isImage = IMAGE.includes(job.fmt);
  // Native errors are technical text: show a plain sentence instead.
  const fail = () => onToast(t.actionFailed);
  const openResult = () => job.output && (job.target === "pdf" && !job.output.count ? onOpenPdf(job.output) : openOutput(job.output, MIME[job.target]).catch(fail));
  // The row folds away first, then leaves the list.
  const [removing, setRemoving] = useState(false);
  const removeRow = () => {
    setRemoving(true);
    setTimeout(() => api.dispatch({ type: "remove", id: job.id }), EXIT_MS);
  };
  const status =
    job.state === "queued"
      ? t.jobQueued
      : job.state === "running"
        ? t.jobRunning
        : job.state === "done"
          ? job.output?.count && job.output.count > 1
            ? t.pagesAsImages(job.output.count)
            : t.jobDone
          : job.state === "cancelled"
            ? t.jobCancelled
            : t.convertErrors[job.error ?? "engine-failed"];
  return (
    <li
      className={`job job-${job.state}${removing ? " removing" : ""}`}
      // Delete, with focus anywhere in the row (its format, its buttons), takes the file off the list.
      onKeyDown={(e) => {
        if (e.key !== "Delete" || job.state === "running" || removing || (e.target as HTMLElement).closest("input, textarea")) return;
        e.preventDefault();
        const row = e.currentTarget;
        (row.nextElementSibling ?? row.previousElementSibling)?.querySelector<HTMLElement>("select, button")?.focus();
        removeRow();
      }}
    >
      <span className="job-icon" aria-hidden>
        {job.state === "done" ? <Check size={ICON.md} /> : job.state === "error" ? <AlertCircle size={ICON.md} /> : isImage ? <ImageIcon size={ICON.md} /> : <FileText size={ICON.md} />}
      </span>
      <span className="job-text">
        <span className="job-name" title={job.name}>
          {job.inputs.length > 1 ? (
            `${job.name} + ${job.inputs.length - 1}`
          ) : job.state === "done" && job.output ? (
            // A finished file's name opens the result, as in a file manager.
            <button type="button" className="job-name-open" onClick={openResult} title={t.openFile}>
              <FileName name={job.name} />
            </button>
          ) : (
            <FileName name={job.name} />
          )}
        </span>
        {/* State changes (done, failed) are read out; the progress bar is not, so it doesn't chatter. */}
        <span className="job-meta" role={job.state === "error" ? "alert" : undefined} aria-live={job.state === "error" ? undefined : "polite"}>
          {job.inputs.length > 1 && <>{t.imagesCount(job.inputs.length)} · </>}
          {status}
        </span>
        {/* Combined pictures, in page order: put them in order before converting. */}
        {job.inputs.length > 1 && job.state === "queued" && (
          <details className="job-order">
            <summary>{t.imagesOrder}</summary>
            <ol>
              {job.inputs.map((input, k) => (
                <li key={`${input.name}-${k}`}>
                  <span className="job-order-name" dir="auto">
                    {input.name}
                  </span>
                  <button
                    className="icon-btn"
                    aria-label={`${t.moveUp}: ${input.name}`}
                    title={t.moveUp}
                    disabled={k === 0}
                    onClick={() => api.dispatch({ type: "moveInput", id: job.id, from: k, to: k - 1 })}
                  >
                    <ArrowUp size={ICON.sm} />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label={`${t.moveDown}: ${input.name}`}
                    title={t.moveDown}
                    disabled={k === job.inputs.length - 1}
                    onClick={() => api.dispatch({ type: "moveInput", id: job.id, from: k, to: k + 1 })}
                  >
                    <ArrowDown size={ICON.sm} />
                  </button>
                </li>
              ))}
            </ol>
          </details>
        )}
        {job.state === "running" && (
          // No progress reported yet: an indeterminate sweep instead of an empty bar.
          <span className={job.progress > 0 ? "job-progress" : "job-progress indeterminate"} role="progressbar" aria-label={t.jobProgress(job.name)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress > 0 ? Math.round(job.progress * 100) : undefined}>
            <span style={{ "--p": Math.max(0.04, job.progress) } as CSSProperties} />
          </span>
        )}
      </span>
      <span className="job-fmt">
        <span className="job-from">{job.fmt.toUpperCase()}</span>
        <ArrowRight size={ICON.sm} className="job-arrow" aria-hidden />
        {job.state === "queued" && targets.length > 1 && job.inputs.length === 1 ? (
          <select
            aria-label={t.convertTo}
            value={job.target}
            onChange={(e) => {
              // Remembered per format: the next file of this kind starts on the same choice.
              saveTarget(job.fmt, e.target.value);
              api.dispatch({ type: "setTarget", id: job.id, target: e.target.value as Target });
            }}
          >
            {targets.map((tg) => (
              <option key={tg} value={tg}>
                {LABEL[tg]}
              </option>
            ))}
          </select>
        ) : (
          <span className="job-to">{LABEL[job.target]}</span>
        )}
      </span>
      <span className="job-actions">
        {job.state === "done" && job.output && (
          <>
            <button className="btn btn-ghost btn-sm" onClick={openResult}>
              <ExternalLink size={ICON.sm} />
              {job.output.count && job.output.count > 1 ? t.openFirstPage : t.openFile}
            </button>
            {platform === "desktop" ? (
              <button className="icon-btn" title={t.showInFolder} aria-label={t.showInFolder} onClick={() => revealOutput(job.output!).catch(fail)}>
                <FolderOpen size={ICON.sm} />
              </button>
            ) : (
              <button className="icon-btn" title={t.share} aria-label={t.share} onClick={() => shareOutput(job.output!, MIME[job.target]).catch(fail)}>
                <Share2 size={ICON.sm} />
              </button>
            )}
          </>
        )}
        {/* A failure with a known way out gets that way as a button, next to Retry (its message names it). */}
        {job.state === "error" && job.error === "office-missing" && api.office?.canInstall && !api.office.installed && (
          <button
            className="icon-btn"
            title={t.officeGet}
            aria-label={t.officeGet}
            onClick={() => {
              api.dispatch({ type: "retry", id: job.id });
              api.askOffice();
            }}
          >
            <Download size={ICON.sm} />
          </button>
        )}
        {job.state === "error" && job.error === "protected" && onUnlock && (
          <button className="icon-btn" title={t.unlockTool} aria-label={t.unlockTool} onClick={onUnlock}>
            <LockKeyholeOpen size={ICON.sm} />
          </button>
        )}
        {job.state === "error" && (
          // For a bug report: the file, the formats and what went wrong, in one line.
          <button
            className="icon-btn"
            title={t.copyErrorDetails}
            aria-label={t.copyErrorDetails}
            onClick={() =>
              copyText(`${job.name} (${job.fmt} → ${job.target}): ${t.convertErrors[job.error ?? "engine-failed"]} [${job.error ?? "engine-failed"}]`).then(
                () => onToast(t.copied),
                () => onToast(t.copyFailed),
              )
            }
          >
            <ClipboardCopy size={ICON.sm} />
          </button>
        )}
        {(job.state === "error" || job.state === "cancelled") && (
          <button className="icon-btn" title={t.retry} aria-label={t.retry} onClick={() => api.dispatch({ type: "retry", id: job.id })}>
            <RotateCcw size={ICON.sm} />
          </button>
        )}
        {job.state === "running" || job.state === "queued" ? (
          <button className="icon-btn" title={t.cancelJob} aria-label={t.cancelJob} onClick={() => (job.state === "running" ? api.cancel(job.id) : removeRow())}>
            <X size={ICON.sm} />
          </button>
        ) : (
          <button className="icon-btn" title={t.remove} aria-label={t.remove} onClick={removeRow} disabled={removing}>
            <X size={ICON.sm} />
          </button>
        )}
      </span>
    </li>
  );
}
