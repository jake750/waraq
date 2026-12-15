import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import { boxOf, partOf, renderPart, type Box } from "./snapPart";

type Props = {
  doc: PDFDocumentProxy;
  /** Quarter turns of the view, in degrees. */
  turn: number;
  /** The picture, and whether it is already on the clipboard. */
  onDone(png: Uint8Array, page: number, copied: boolean): void;
  onCancel(): void;
  onMiss(): void;
};

/** Copies a PNG (still being made) to the clipboard, where the platform allows pictures there. */
async function copyPng(png: Promise<Blob>): Promise<boolean> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
  try {
    // A promise keeps the click's permission while the picture is drawn.
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return true;
  } catch {
    return false;
  }
}

/** Drag over a page to copy that part of it as a picture. */
export default function Snapshot({ doc, turn, onDone, onCancel, onMiss }: Props) {
  const t = useT();
  const start = useRef<[number, number] | null>(null);
  const [sel, setSel] = useState<Box | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onCancel());
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onCancel]);
  const up = (e: React.PointerEvent) => {
    const a = start.current;
    start.current = null;
    if (!a || busy) return;
    const box = boxOf(a, [e.clientX, e.clientY]);
    setSel(null);
    // The page under the middle of the box.
    const page = document
      .elementsFromPoint(box.x + box.w / 2, box.y + box.h / 2)
      .map((el) => el.closest<HTMLElement>(".page[data-page]"))
      .find(Boolean);
    const r = page?.getBoundingClientRect();
    const part = r && partOf(box, { x: r.left, y: r.top, w: r.width, h: r.height });
    if (!page || !part) return onMiss();
    const n = Number(page.dataset.page);
    setBusy(true);
    const png = renderPart(doc, n, part, turn);
    const copied = copyPng(png);
    Promise.all([png, copied])
      .then(async ([blob, ok]) => onDone(new Uint8Array(await blob.arrayBuffer()), n, ok))
      .catch(onMiss)
      .finally(() => setBusy(false));
  };
  return (
    <div
      className="snap-layer"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = [e.clientX, e.clientY];
        setSel({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
      }}
      onPointerMove={(e) => start.current && setSel(boxOf(start.current, [e.clientX, e.clientY]))}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null;
        setSel(null);
      }}
    >
      <div className="snap-hint" role="status" onPointerDown={(e) => e.stopPropagation()}>
        <span>{busy ? t.working : t.snapHint}</span>
        <button className="icon-btn" onClick={onCancel} aria-label={t.cancel} title={t.cancel}>
          <X size={ICON.sm} />
        </button>
      </div>
      {sel && <div className="snap-box" style={{ left: sel.x, top: sel.y, width: sel.w, height: sel.h }} />}
    </div>
  );
}
