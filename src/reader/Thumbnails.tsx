import type { NightOptions } from "./night";
import { memo, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import PdfThumb from "../pdf/PdfThumb";
import { useT } from "../i18n";
import { pageLabel } from "./pageLabels";

/** Larger thumbnails (and a wider panel, in reader.css) on big screens; follows the window as it is resized. */
const thumbWidth = () => (typeof window !== "undefined" && window.innerWidth >= 1400 ? 168 : 132);
function useThumbWidth() {
  const [w, setW] = useState(thumbWidth);
  useEffect(() => {
    const on = () => setW(thumbWidth());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

type Props = {
  doc: PDFDocumentProxy;
  ratio: number;
  current: number;
  night?: NightOptions | false;
  /** Bookmarked pages (1-based) get a small ribbon. */
  marked?: ReadonlySet<number>;
  labels?: string[] | null;
  onPick(page: number): void;
};

/** Page thumbnails; each renders only while near the visible part of the list. Arrow keys move between them. */
export default function Thumbnails({ doc, ratio, current, night = false, marked, labels, onPick }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const width = useThumbWidth();
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-thumb="${current}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [current]);
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const at = Number((document.activeElement as HTMLElement | null)?.dataset.thumb);
    if (!at) return;
    const to = e.key === "ArrowDown" || e.key === "ArrowRight" ? at + 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 1 : e.key === "End" ? doc.numPages : 0;
    if (to < 1 || to > doc.numPages) return;
    e.preventDefault();
    const el = listRef.current?.querySelector<HTMLElement>(`[data-thumb="${to}"]`);
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  };
  return (
    <div className="thumbs" ref={listRef} onKeyDown={onKey}>
      {Array.from({ length: doc.numPages }, (_, i) => (
        <Thumb
          key={i}
          doc={doc}
          page={i + 1}
          width={width}
          height={width * ratio}
          active={current === i + 1}
          marked={!!marked?.has(i + 1)}
          label={pageLabel(labels, i + 1)}
          night={night}
          onPick={onPick}
        />
      ))}
    </div>
  );
}

const Thumb = memo(function Thumb({
  doc,
  page,
  width,
  height,
  active,
  marked,
  label,
  night,
  onPick,
}: {
  doc: PDFDocumentProxy;
  page: number;
  width: number;
  height: number;
  active: boolean;
  marked: boolean;
  label: string | null;
  night: NightOptions | false;
  onPick(page: number): void;
}) {
  const t = useT();
  return (
    <button
      className="thumb"
      data-thumb={page}
      aria-current={active ? "page" : undefined}
      aria-label={`${t.page} ${page}${label ? ` (${label})` : ""}${marked ? `, ${t.bookmarked}` : ""}`}
      onClick={() => onPick(page)}
    >
      <PdfThumb className={night ? (night.secret ? "thumb-canvas sepia secret" : night.sepia ? "thumb-canvas sepia" : "thumb-canvas night") : "thumb-canvas"} doc={doc} index={page - 1} width={width} height={height} night={night} margin={300} />
      {marked && <i className="thumb-mark" aria-hidden />}
      <span dir="auto">{label ?? page}</span>
    </button>
  );
});
