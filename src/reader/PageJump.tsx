import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { parsePageNumber } from "./layout";

type Props = { current: number; total: number; onGo(page: number): void; onClose(): void };

/** Phones: the page chip's popover, a slider across the document plus a box to type a page. */
export default function PageJump({ current, total, onGo, onClose }: Props) {
  const t = useT();
  const [page, setPage] = useState(current);
  const [typed, setTyped] = useState("");
  const slider = useRef<HTMLInputElement>(null);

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
    const v = parsePageNumber(typed);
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
            <b>{page}</b> / {total}
          </output>
        </div>
        <input
          ref={slider}
          type="range"
          min={1}
          max={total}
          step={1}
          value={page}
          aria-label={t.goToPage}
          aria-valuetext={`${page} ${t.pageOf(total)}`}
          onChange={(e) => setPage(Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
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
            inputMode="numeric"
            enterKeyHint="go"
            placeholder={String(current)}
            aria-label={t.goToPage}
            onChange={(e) => setTyped(e.target.value.replace(/[^\d٠-٩۰-۹]/g, ""))}
          />
          <span>{t.pageOf(total)}</span>
        </form>
      </div>
    </>
  );
}
