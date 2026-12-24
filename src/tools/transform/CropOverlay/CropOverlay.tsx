import { type PointerEvent as ReactPointerEvent, useRef } from "react";
import type { CropRect } from "../../../lib/ffmpeg";
import { MIN_CROP_SIZE, clampCropRect } from "../cropMath";
import styles from "./CropOverlay.module.css";

type DragHandle = "move" | "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

interface DragState {
  handle: DragHandle;
  startClientX: number;
  startClientY: number;
  startRect: CropRect;
  stageWidth: number;
  stageHeight: number;
}

interface CropOverlayProps {
  frameWidth: number;
  frameHeight: number;
  crop: CropRect | null;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (next: CropRect) => void;
}

const HANDLES: { id: Exclude<DragHandle, "move">; className: string }[] = [
  { id: "nw", className: styles.handleNw },
  { id: "n", className: styles.handleN },
  { id: "ne", className: styles.handleNe },
  { id: "e", className: styles.handleE },
  { id: "se", className: styles.handleSe },
  { id: "s", className: styles.handleS },
  { id: "sw", className: styles.handleSw },
  { id: "w", className: styles.handleW },
];

export function CropOverlay({
  frameWidth,
  frameHeight,
  crop,
  disabled = false,
  ariaLabel,
  onChange,
}: CropOverlayProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  if (frameWidth < MIN_CROP_SIZE || frameHeight < MIN_CROP_SIZE) {
    return null;
  }

  const activeRect: CropRect = crop ?? {
    x: 0,
    y: 0,
    width: frameWidth & ~1,
    height: frameHeight & ~1,
  };

  const startDrag = (
    handle: DragHandle,
    event: ReactPointerEvent<HTMLElement>,
  ) => {
    if (disabled) return;
    const stage = stageRef.current;
    if (!stage) return;
    event.preventDefault();
    event.stopPropagation();

    const bounds = stage.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    dragRef.current = {
      handle,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startRect: activeRect,
      stageWidth: bounds.width,
      stageHeight: bounds.height,
    };

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    const dx = Math.round(
      ((event.clientX - drag.startClientX) / drag.stageWidth) * frameWidth,
    );
    const dy = Math.round(
      ((event.clientY - drag.startClientY) / drag.stageHeight) * frameHeight,
    );

    const { x: sx, y: sy, width: sw, height: sh } = drag.startRect;
    const sx2 = sx + sw;
    const sy2 = sy + sh;

    if (drag.handle === "move") {
      const nextX = Math.min(frameWidth - sw, Math.max(0, sx + dx));
      const nextY = Math.min(frameHeight - sh, Math.max(0, sy + dy));
      onChange(
        clampCropRect(
          { x: nextX, y: nextY, width: sw, height: sh },
          frameWidth,
          frameHeight,
        ),
      );
      return;
    }

    let left = sx;
    let right = sx2;
    let top = sy;
    let bottom = sy2;

    if (drag.handle.includes("w")) {
      left = Math.min(right - MIN_CROP_SIZE, Math.max(0, sx + dx));
    }
    if (drag.handle.includes("e")) {
      right = Math.max(left + MIN_CROP_SIZE, Math.min(frameWidth, sx2 + dx));
    }
    if (drag.handle.includes("n")) {
      top = Math.min(bottom - MIN_CROP_SIZE, Math.max(0, sy + dy));
    }
    if (drag.handle.includes("s")) {
      bottom = Math.max(top + MIN_CROP_SIZE, Math.min(frameHeight, sy2 + dy));
    }

    // Round width & height down to even numbers while keeping anchored edges stable
    let nextW = Math.max(MIN_CROP_SIZE, (right - left) & ~1);
    let nextH = Math.max(MIN_CROP_SIZE, (bottom - top) & ~1);

    if (drag.handle.includes("w")) {
      left = right - nextW;
    }
    if (drag.handle.includes("n")) {
      top = bottom - nextH;
    }

    if (left + nextW > frameWidth) {
      nextW = (frameWidth - left) & ~1;
    }
    if (top + nextH > frameHeight) {
      nextH = (frameHeight - top) & ~1;
    }

    onChange(
      clampCropRect(
        { x: left, y: top, width: nextW, height: nextH },
        frameWidth,
        frameHeight,
      ),
    );
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const leftPct = (activeRect.x / frameWidth) * 100;
  const topPct = (activeRect.y / frameHeight) * 100;
  const widthPct = (activeRect.width / frameWidth) * 100;
  const heightPct = (activeRect.height / frameHeight) * 100;

  return (
    <div
      ref={stageRef}
      className={`${styles.overlay} ${disabled ? styles.overlayDisabled : ""}`}
      aria-label={ariaLabel}
    >
      <div
        className={styles.cropBox}
        style={{
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${widthPct}%`,
          height: `${heightPct}%`,
        }}
        onPointerDown={(e) => startDrag("move", e)}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className={styles.grid} aria-hidden="true">
          <span className={styles.gridV1} />
          <span className={styles.gridV2} />
          <span className={styles.gridH1} />
          <span className={styles.gridH2} />
        </div>

        <span className={styles.dimTag} aria-hidden="true">
          {activeRect.width}×{activeRect.height}
        </span>

        {HANDLES.map((h) => (
          <span
            key={h.id}
            className={`${styles.handle} ${h.className}`}
            onPointerDown={(e) => startDrag(h.id, e)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
        ))}
      </div>
    </div>
  );
}
