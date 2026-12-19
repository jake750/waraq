import { useEffect, useRef } from "react";

/** Escape closes a dialog wherever the focus is: a click on its empty space leaves the focus outside it. */
export function useEscape(run: () => void): void {
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      live.current();
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, []);
}
