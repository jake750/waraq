import { useRef, type PointerEvent } from "react";

/** Pulled further than this (px), or flicked faster than FLICK (px/ms), the sheet closes. */
const CLOSE_AT = 96;
const FLICK = 0.5;

/**
 * Drag a bottom sheet down by its handle to close it. Pulling up rubber-bands (a quarter of the
 * finger's travel); letting go short of the threshold springs it back. Spread the result on the handle.
 */
export function useSheetDrag(onClose: () => void) {
  const drag = useRef<{ y: number; t: number; id: number; sheet: HTMLElement } | null>(null);
  const offset = (dy: number) => (dy < 0 ? dy / 4 : dy);
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      const sheet = e.currentTarget.closest<HTMLElement>(".sheet, .reader-panel, .more-menu");
      if (!sheet || e.button !== 0) return;
      drag.current = { y: e.clientY, t: performance.now(), id: e.pointerId, sheet };
      e.currentTarget.setPointerCapture(e.pointerId);
      sheet.classList.remove("settling");
      sheet.classList.add("dragging");
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (d?.id !== e.pointerId) return;
      d.sheet.style.transform = `translateY(${offset(e.clientY - d.y)}px)`;
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (d?.id !== e.pointerId) return;
      drag.current = null;
      const dy = e.clientY - d.y;
      const v = dy / Math.max(1, performance.now() - d.t);
      d.sheet.classList.remove("dragging");
      if (dy > CLOSE_AT || (dy > 16 && v > FLICK)) {
        onClose();
        return;
      }
      d.sheet.classList.add("settling");
      d.sheet.style.transform = "";
    },
    onPointerCancel() {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      d.sheet.classList.remove("dragging");
      d.sheet.classList.add("settling");
      d.sheet.style.transform = "";
    },
  };
}
