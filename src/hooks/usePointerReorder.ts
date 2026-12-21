import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

interface UsePointerReorderOptions<TKey> {
  mode: "index" | "insert";
  /** Ordered item keys, required when `mode === "insert"`. */
  itemKeys?: readonly TKey[];
  disabled?: boolean;
  onReorder: (from: number, target: number) => void;
}

/**
 * Pointer-based vertical drag-to-reorder hook (avoids WebView2 HTML5 drag conflicts).
 * Supports hovering row indices (`"index"`) or midpoint insertion slots (`"insert"`).
 */
export const usePointerReorder = <TKey extends string | number = number>({
  mode,
  itemKeys,
  disabled = false,
  onReorder,
}: UsePointerReorderOptions<TKey>) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [targetIndex, setTargetIndex] = useState<number | null>(null);

  const dragIndexRef = useRef<number | null>(null);
  const targetIndexRef = useRef<number | null>(null);
  const rowRefs = useRef<Map<TKey, HTMLLIElement>>(new Map());
  const itemKeysRef = useRef(itemKeys);
  itemKeysRef.current = itemKeys;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  useEffect(() => {
    if (dragIndex === null) return;

    const resolveTarget = (clientY: number): number | null => {
      if (mode === "insert") {
        const keys = itemKeysRef.current ?? [];
        for (const [i, key] of keys.entries()) {
          const el = rowRefs.current.get(key);
          if (!el) continue;
          const { top, height } = el.getBoundingClientRect();
          if (clientY < top + height / 2) return i;
        }
        return keys.length;
      }

      let target = dragIndexRef.current;
      for (const [key, el] of rowRefs.current.entries()) {
        const { top, bottom } = el.getBoundingClientRect();
        if (clientY >= top && clientY <= bottom) {
          target = typeof key === "number" ? key : target;
          break;
        }
      }
      return target;
    };

    const handlePointerMove = ({ clientY }: PointerEvent) => {
      const next = resolveTarget(clientY);
      if (next !== null && next !== targetIndexRef.current) {
        targetIndexRef.current = next;
        setTargetIndex(next);
      }
    };

    const handlePointerUp = () => {
      const from = dragIndexRef.current;
      const target = targetIndexRef.current;
      dragIndexRef.current = null;
      targetIndexRef.current = null;
      setDragIndex(null);
      setTargetIndex(null);

      if (from !== null && target !== null) {
        onReorderRef.current(from, target);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [dragIndex, mode]);

  const startReorder = useCallback(
    (index: number, e: ReactPointerEvent) => {
      if (e.button !== 0 || disabled) return;
      e.preventDefault();
      dragIndexRef.current = index;
      targetIndexRef.current = index;
      setDragIndex(index);
      setTargetIndex(index);
    },
    [disabled],
  );

  const registerRow = useCallback((key: TKey, el: HTMLLIElement | null) => {
    if (el) rowRefs.current.set(key, el);
    else rowRefs.current.delete(key);
  }, []);

  return {
    dragIndex,
    targetIndex,
    rowRefs,
    startReorder,
    registerRow,
  };
};
