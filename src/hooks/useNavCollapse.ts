import { useEffect, useState, type RefObject } from "react";
import {
  resolveNavCollapseMode,
  type NavCollapseMode,
} from "@/lib/navigationConfig";

/**
 * Measures the center navigation slot and returns a collapse mode so the
 * header adapts to available content width rather than viewport assumptions alone.
 */
export function useNavCollapse(
  centerRef: RefObject<HTMLElement | null>,
  enabled: boolean,
): NavCollapseMode {
  const [mode, setMode] = useState<NavCollapseMode>("full");

  useEffect(() => {
    if (!enabled) {
      setMode("sheet");
      return;
    }

    const el = centerRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      setMode("full");
      return;
    }

    const update = () => {
      const width = el.getBoundingClientRect().width;
      setMode(resolveNavCollapseMode(width));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [centerRef, enabled]);

  return mode;
}
