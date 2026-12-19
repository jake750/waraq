import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useT } from "../i18n";
import { BACK_DIALOG, useBack } from "../shell/back";
import { ICON } from "../shell/icons";
import Presence from "../ui/Presence";
import { useSheetDrag } from "../ui/useSheetDrag";

/** A sheet from the bottom on phones, a panel in the middle on larger screens. Lives under <body>. */
export default function WSheet({ show, title, onClose, children, wide }: { show: boolean; title: string; onClose(): void; children?: ReactNode; wide?: boolean }) {
  const t = useT();
  const id = useId();
  const drag = useSheetDrag(onClose);
  useBack(show, onClose, BACK_DIALOG);
  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [show, onClose]);
  return createPortal(
    <Presence show={show} modal>
      <div className="scrim w-scrim" onClick={onClose} />
      <div className={`sheet settings w-sheet${wide ? " w-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="sheet-handle" {...drag} />
        <div className="sheet-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close} title={t.close}>
            <X size={ICON.md} />
          </button>
        </div>
        {children}
      </div>
    </Presence>,
    document.body,
  );
}

export type Ask = { title: string; value?: string; label: string; ok: string; hint?: string; type?: "text" | "url" | "password" | "date"; run(value: string): void; empty?: boolean; extra?: { label: string; run(): void; danger?: boolean } };

/** One question with one answer: a name, an address, a description. */
export function AskSheet({ ask, onClose }: { ask: Ask | null; onClose(): void }) {
  return (
    <WSheet show={!!ask} title={ask?.title ?? ""} onClose={onClose}>
      {ask && <AskForm key={ask.title + ask.value} ask={ask} onClose={onClose} />}
    </WSheet>
  );
}

function AskForm({ ask, onClose }: { ask: Ask; onClose(): void }) {
  const [v, setV] = useState(ask.value ?? "");
  return (
    // An address may come without its "https://"; the browser's own check would refuse it.
    <form
      className="w-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!ask.empty && !v.trim()) return;
        onClose();
        ask.run(v.trim());
      }}
    >
      <label className="field">
        <span className="field-label">{ask.label}</span>
        <input className="text-input" autoFocus type={ask.type ?? "text"} dir={ask.type === "url" ? "ltr" : "auto"} value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()} autoComplete="off" />
      </label>
      {ask.hint && <p className="settings-hint">{ask.hint}</p>}
      <div className="w-actions">
        {ask.extra && (
          <button
            type="button"
            className={`btn btn-ghost${ask.extra.danger ? " w-danger" : ""}`}
            onClick={() => {
              onClose();
              ask.extra!.run();
            }}
          >
            {ask.extra.label}
          </button>
        )}
        <button className="btn btn-primary" disabled={!ask.empty && !v.trim()}>
          {ask.ok}
        </button>
      </div>
    </form>
  );
}
