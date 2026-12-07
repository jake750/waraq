import { useEffect, useState } from "react";
import { countAt } from "./useFlip";

/** Counts from 0 to `target` over `ms`; shows the target at once under reduced motion. */
export function useCountUp(target: number, ms = 700): number {
  const [v, setV] = useState(target);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setV(target);
      return;
    }
    const start = performance.now();
    let id = 0;
    const tick = (now: number) => {
      setV(countAt(target, (now - start) / ms));
      if (now - start < ms) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [target, ms]);
  return v;
}
