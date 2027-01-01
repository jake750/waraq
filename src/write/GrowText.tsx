import { useCallback, useEffect, useRef, type ComponentProps, type Ref } from "react";

/** A one-line field that gets taller as its words need: while typing, and when its width changes (a tablet turned). */
export default function GrowText({ inputRef, onInput, ...rest }: ComponentProps<"textarea"> & { inputRef?: Ref<HTMLTextAreaElement> }) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  const grow = useCallback(() => {
    const el = own.current;
    if (!el) return;
    el.style.height = "0";
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  useEffect(grow, [grow, rest.value]);
  useEffect(() => {
    const el = own.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      grow();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [grow]);
  return (
    <textarea
      rows={1}
      {...rest}
      ref={(el) => {
        own.current = el;
        if (typeof inputRef === "function") inputRef(el);
        else if (inputRef) inputRef.current = el;
      }}
      onInput={(e) => {
        grow();
        onInput?.(e);
      }}
    />
  );
}
