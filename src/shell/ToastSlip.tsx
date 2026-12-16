import { useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { ICON } from "./icons";
import type { ToastKind } from "./toast";

type Props = {
  msg: string;
  kind: ToastKind;
  /** Label and action of the optional button (Undo). */
  action?: { label: string; run(): void };
  onDismiss(): void;
};

/** Long messages stay longer: about 70 ms per character, between 4 and 10 seconds. */
export const toastMs = (msg: string) => Math.min(10000, Math.max(4000, msg.length * 70));

/** How far a swipe must go (px) before it dismisses; shorter swipes spring back. */
const SWIPE_AWAY = 64;

/**
 * The message slip at the bottom. Its timer pauses while it is hovered or focused (time to read or
 * reach Undo); a sideways swipe or flick sends it away.
 */
export default function Toast({ msg, kind, action, onDismiss }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const left = useRef(toastMs(msg));
  const drag = useRef<{ x: number; t: number; id: number } | null>(null);

  useEffect(() => {
    left.current = toastMs(msg);
  }, [msg]);
  useEffect(() => {
    if (paused) return;
    const start = performance.now();
    const id = setTimeout(onDismiss, left.current);
    return () => {
      clearTimeout(id);
      left.current = Math.max(1500, left.current - (performance.now() - start));
    };
  }, [paused, msg, onDismiss]);

  const move = (dx: number) => {
    const n = el.current;
    if (!n) return;
    n.style.transform = `translateX(${dx}px)`;
    n.style.opacity = String(Math.max(0, 1 - Math.abs(dx) / 200));
  };
  const Icon = kind === "error" ? CircleAlert : kind === "success" ? CircleCheck : Info;
  return (
    <div
      ref={el}
      className={`toast toast-${kind}`}
      role={kind === "error" ? "alert" : "status"}
      onPointerEnter={(e) => e.pointerType === "mouse" && setPaused(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      // Escape sends it away once it has the focus (reached with Tab, for its Undo).
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onDismiss();
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        drag.current = { x: e.clientX, t: performance.now(), id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add("swiping");
        e.currentTarget.classList.remove("settling");
        setPaused(true);
      }}
      onPointerMove={(e) => {
        if (drag.current?.id === e.pointerId) move(e.clientX - drag.current.x);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        drag.current = null;
        const dx = e.clientX - d.x;
        const v = Math.abs(dx) / Math.max(1, performance.now() - d.t); // px per ms
        const n = e.currentTarget;
        n.classList.remove("swiping");
        n.classList.add("settling");
        if (Math.abs(dx) > SWIPE_AWAY || v > 0.6) {
          move(Math.sign(dx || 1) * 320);
          setTimeout(onDismiss, 180);
        } else {
          move(0);
          setPaused(false);
        }
      }}
      onPointerCancel={() => {
        drag.current = null;
        el.current?.classList.remove("swiping");
        move(0);
        setPaused(false);
      }}
    >
      <Icon size={ICON.md} className="toast-icon" aria-hidden />
      <span dir="auto">{msg}</span>
      {action && (
        <button type="button" className="toast-action" onClick={action.run}>
          {action.label}
        </button>
      )}
    </div>
  );
}
