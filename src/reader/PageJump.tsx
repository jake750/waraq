import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { parsePageNumber } from "./layout";
import { pageFromLabel, pageLabel } from "./pageLabels";
import { BACK_DIALOG, useBack } from "../shell/back";

/**
 * `labels`: the printed page names (iv, A-3), when the file has them; the box takes those too.
 * `rtl`: the document reads right to left, so the slider starts at the right whatever the app's language.
 */
type Props = { current: number; total: number; labels?: string[] | null; rtl?: boolean; onGo(page: number): void; onClose(): void };

/** Phones: the page chip's popover, a slider across the document plus a box to type a page. */
export default function PageJump({ current, total, labels, rtl, onGo, onClose }: Props) {
  const t = useT();
  const [page, setPage] = useState(current);
  const [typed, setTyped] = useState("");
  const slider = useRef<HTMLInputElement>(null);

  useBack(true, onClose, BACK_DIALOG);
  // Escape or a tap outside closes; the slider takes focus so arrow keys move it at once.
  useEffect(() => {
    slider.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  // The view follows when the slider is let go (not on every step of a drag).
  const commit = () => page !== current && onGo(page);
  const submit = () => {
    // A printed label ("iv") first, then a plain page number.
    const v = pageFromLabel(labels, typed) ?? parsePageNumber(typed);
    if (!Number.isFinite(v)) return;
    onGo(Math.min(Math.max(1, v), total));
    onClose();
  };

  return (
    <>
      <div className="tone-scrim" onClick={onClose} />
      <div className="tone-menu page-jump" role="dialog" aria-label={t.goToPage}>
        <div className="page-jump-head">
          <span>{t.goToPage}</span>
          <output dir="ltr">
            {pageLabel(labels, page) && <span className="page-jump-label">{pageLabel(labels, page)} · </span>}
            <b>{page}</b> / {total}
          </output>
        </div>
        <input
          ref={slider}
          type="range"
          dir={rtl === undefined ? undefined : rtl ? "rtl" : "ltr"}
          min={1}
          max={total}
          step={1}
          value={page}
          aria-label={t.goToPage}
          aria-valuetext={`${page} ${t.pageOf(total)}`}
          onChange={(e) => setPage(Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          // The slider's own keys move it (arrows, Home/End, Page Up/Down); Enter goes there and closes.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            commit();
            onClose();
          }}
        />
        <form
          className="page-jump-type"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            value={typed}
            inputMode={labels ? "text" : "numeric"}
            enterKeyHint="go"
            placeholder={String(current)}
            aria-label={t.goToPage}
            onChange={(e) => setTyped(labels ? e.target.value : e.target.value.replace(/[^\d٠-٩۰-۹]/g, ""))}
          />
          <span>{t.pageOf(total)}</span>
        </form>
      </div>
    </>
  );
}
