import { useCallback, useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FolderOpen,
  GripVertical,
  Layers,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { FfmpegBanner } from "../../../components/FfmpegBanner/FfmpegBanner";
import { BottomBar } from "../../../components/layout/BottomBar/BottomBar";
import { ProgressBar } from "../../../components/ProgressBar/ProgressBar";
import { VideoCard } from "../../../components/VideoCard/VideoCard";
import {
  VideoDropzone,
  pickVideoFiles,
} from "../../../components/VideoDropzone/VideoDropzone";
import {
  type CombinePlan,
  type CombineResult,
  type ProgressUpdate,
  type VideoInfo,
  combineVideos,
  formatBytes,
  formatDuration,
  planCombine,
  probeVideos,
} from "../../../lib/ffmpeg";
import { resolveOutputDir } from "../../../lib/settings";
import type { ToolProps } from "../../types";
import styles from "./CombineVideosTool.module.css";

interface QueueItem {
  id: string;
  info: VideoInfo;
}

let nextItemId = 1;

export function CombineVideosTool({ ffmpegStatus, settings }: ToolProps) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [plan, setPlan] = useState<CombinePlan | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [isCombining, setIsCombining] = useState(false);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CombineResult | null>(null);

  // Pointer-based drag-to-reorder state (avoids WebView2 HTML5 drag conflict)
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const dragIndexRef = useRef<number | null>(null);
  const overIndexRef = useRef<number | null>(null);
  const rowRefs = useRef<Map<number, HTMLLIElement>>(new Map());

  const addPaths = useCallback(async (paths: string[]) => {
    setError(null);
    setResult(null);
    setIsProbing(true);
    try {
      const probed = await probeVideos(paths);
      setItems((prev) => [
        ...prev,
        ...probed.map((info) => ({ id: `clip-${nextItemId++}`, info })),
      ]);
    } catch (err) {
      setError(String(err));
    } finally {
      setIsProbing(false);
    }
  }, []);

  // Recompute Rust combine plan whenever queue changes
  useEffect(() => {
    if (items.length === 0) {
      setPlan(null);
      return;
    }
    let cancelled = false;
    planCombine(items.map((item) => item.info))
      .then((nextPlan) => {
        if (!cancelled) setPlan(nextPlan);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [items]);

  // Global pointer tracking for smooth drag-and-drop list reordering
  useEffect(() => {
    if (dragIndex === null) return;

    const handlePointerMove = (e: PointerEvent) => {
      let target = dragIndexRef.current;
      for (const [idx, el] of rowRefs.current.entries()) {
        const rect = el.getBoundingClientRect();
        if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
          target = idx;
          break;
        }
      }
      if (target !== null && target !== overIndexRef.current) {
        overIndexRef.current = target;
        setOverIndex(target);
      }
    };

    const handlePointerUp = () => {
      const from = dragIndexRef.current;
      const to = overIndexRef.current;
      if (from !== null && to !== null && from !== to) {
        setItems((prev) => {
          const next = [...prev];
          const [moved] = next.splice(from, 1);
          next.splice(to, 0, moved);
          return next;
        });
        setResult(null);
      }
      dragIndexRef.current = null;
      overIndexRef.current = null;
      setDragIndex(null);
      setOverIndex(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [dragIndex]);

  const startReorder = (index: number, e: React.PointerEvent) => {
    if (e.button !== 0 || isCombining) return;
    e.preventDefault();
    dragIndexRef.current = index;
    overIndexRef.current = index;
    setDragIndex(index);
    setOverIndex(index);
  };

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setResult(null);
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setResult(null);
  };

  const clearQueue = () => {
    setItems([]);
    setPlan(null);
    setResult(null);
    setError(null);
  };

  const handleBrowse = async () => {
    if (!isTauri()) {
      setError("Run via `pnpm tauri dev` to access local files and FFmpeg.");
      return;
    }
    const paths = await pickVideoFiles({
      multiple: true,
      title: "Select videos to combine",
    });
    if (paths && paths.length > 0) {
      await addPaths(paths);
    }
  };

  const handleCombine = async () => {
    if (items.length < 2 || !plan) return;
    setError(null);
    setResult(null);

    const ext = plan.outputExtension || "mp4";
    const baseDir = resolveOutputDir(settings, items[0].info.path);
    const defaultPath = baseDir ? `${baseDir}/combined.${ext}` : `combined.${ext}`;

    const outputPath = await save({
      title: "Save combined video",
      defaultPath,
      filters: [{ name: `${ext.toUpperCase()} Video`, extensions: [ext] }],
    });
    if (!outputPath) return;

    setIsCombining(true);
    setProgress({
      percent: 0,
      message: "Starting video combine...",
      detail: null,
    });
    try {
      const res = await combineVideos(
        items.map((item) => item.info.path),
        outputPath,
        (update) => setProgress(update),
      );
      setResult(res);
      if (settings.autoRevealOutput) {
        void revealItemInDir(res.outputPath);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setIsCombining(false);
      setProgress(null);
    }
  };

  const canCombine =
    items.length >= 2 &&
    !isCombining &&
    !isProbing &&
    ffmpegStatus?.available !== false;

  return (
    <section className={styles.toolView}>
      <header className={styles.toolHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <Layers size={14} strokeWidth={2} />
            </span>
            <h1>Combine Videos</h1>
          </div>
          <p className={styles.muted}>
            Merge multiple clips in order with zero quality loss when formats match.
          </p>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={() => void handleBrowse()}
            disabled={isCombining}
          >
            <Plus size={15} />
            <span>Add Videos</span>
          </button>
          {items.length > 0 && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={clearQueue}
              disabled={isCombining}
            >
              <Trash2 size={15} />
              <span>Clear</span>
            </button>
          )}
        </div>
      </header>

      <FfmpegBanner ffmpegStatus={ffmpegStatus} />

      <VideoDropzone
        multiple
        compact={items.length > 0}
        disabled={isCombining}
        isProbing={isProbing}
        dialogTitle="Select videos to combine"
        title={
          items.length === 0
            ? "Drag & drop video files here, or click to browse"
            : "Drop more videos anywhere to append to the queue"
        }
        activeTitle="Drop videos to add to queue"
        onFilesSelected={addPaths}
        onError={setError}
      />

      {items.length > 0 && (
        <div className={styles.queueSection}>
          <div className={styles.queueHeader}>
            <span className={styles.sectionLabel}>
              Queue ({items.length} {items.length === 1 ? "clip" : "clips"})
            </span>
            <span className={`${styles.muted} ${styles.small}`}>
              Drag rows to reorder
            </span>
          </div>

          <ul
            className={`${styles.clipList} ${dragIndex !== null ? styles.reordering : ""}`}
          >
            {items.map((item, idx) => {
              const isDragging = dragIndex === idx;
              const isTarget =
                dragIndex !== null && overIndex === idx && dragIndex !== idx;

              return (
                <li
                  key={item.id}
                  ref={(el) => {
                    if (el) rowRefs.current.set(idx, el);
                    else rowRefs.current.delete(idx);
                  }}
                >
                  <VideoCard
                    info={item.info}
                    className={`${isDragging ? styles.dragging : ""} ${isTarget ? styles.dropTarget : ""}`}
                    leading={
                      <>
                        <button
                          type="button"
                          className={styles.dragHandle}
                          aria-label={`Drag to reorder ${item.info.fileName}`}
                          onPointerDown={(e) => startReorder(idx, e)}
                          disabled={isCombining}
                        >
                          <GripVertical size={15} />
                        </button>
                        <span className={styles.clipIndex}>{idx + 1}</span>
                      </>
                    }
                    actions={
                      <>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          aria-label="Move up"
                          disabled={idx === 0 || isCombining}
                          onClick={() => moveItem(idx, idx - 1)}
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          aria-label="Move down"
                          disabled={idx === items.length - 1 || isCombining}
                          onClick={() => moveItem(idx, idx + 1)}
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                          aria-label="Remove"
                          disabled={isCombining}
                          onClick={() => removeItem(item.id)}
                        >
                          <X size={14} />
                        </button>
                      </>
                    }
                  />
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {isCombining && progress && (
        <ProgressBar
          percent={progress.percent}
          label={progress.message}
          detail={progress.detail}
        />
      )}

      {error && (
        <div className={`${styles.banner} ${styles.bannerError}`}>{error}</div>
      )}

      {result && (
        <div
          className={`${styles.banner} ${styles.bannerSuccess} ${styles.resultBanner}`}
        >
          <div className={styles.resultContent}>
            <CheckCircle2 size={18} className={styles.bannerIcon} />
            <div>
              <strong>Combined successfully</strong> in{" "}
              {(result.elapsedMs / 1000).toFixed(2)}s —{" "}
              {formatBytes(result.outputSizeBytes)}
              <div className={styles.resultPath} title={result.outputPath}>
                {result.outputPath}
              </div>
            </div>
          </div>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={() => void revealItemInDir(result.outputPath)}
          >
            <FolderOpen size={15} />
            <span>Show in Folder</span>
          </button>
        </div>
      )}

      {plan && items.length > 0 && (
        <BottomBar
          ariaLabel="Combine videos"
          actions={
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void handleCombine()}
              disabled={!canCombine}
            >
              {isCombining ? (
                <Loader2 size={15} className={styles.spin} />
              ) : (
                <Layers size={15} />
              )}
              <span>
                {isCombining
                  ? "Combining..."
                  : items.length < 2
                    ? "Add 1+ more video"
                    : `Combine ${items.length} Videos`}
              </span>
            </button>
          }
        >
          <div className={styles.planInfo}>
            <div className={styles.planBadges}>
              <span
                className={`${styles.pill} ${
                  plan.mode === "lossless_copy"
                    ? styles.pillSuccess
                    : styles.pillInfo
                }`}
              >
                {plan.mode === "lossless_copy"
                  ? "Lossless Stream Copy"
                  : "Auto-Standardized"}
              </span>
              <span className={`${styles.pill} ${styles.pillNeutral}`}>
                Output: .{plan.outputExtension.toUpperCase()}
              </span>
              <span className={`${styles.muted} ${styles.small}`}>
                Est. size ~{formatBytes(plan.totalInputBytes)}
                {plan.totalDurationSecs !== null
                  ? ` · ${formatDuration(plan.totalDurationSecs)}`
                  : ""}
              </span>
            </div>
            <p className={styles.planReason}>{plan.reason}</p>
          </div>
        </BottomBar>
      )}
    </section>
  );
}
