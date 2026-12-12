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
import { useTranslation } from "react-i18next";
import { FfmpegBanner } from "../../../components/FfmpegBanner/FfmpegBanner";
import { BottomBar } from "../../../components/layout/BottomBar/BottomBar";
import { ProgressBar } from "../../../components/ProgressBar/ProgressBar";
import { VideoCard } from "../../../components/VideoCard/VideoCard";
import {
  VideoDropzone,
  pickVideoFiles,
} from "../../../components/VideoDropzone/VideoDropzone";
import {
  translateBackendError,
  translateCombineReason,
  translateProgress,
} from "../../../i18n/messages";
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
  const { t, i18n } = useTranslation();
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
      setError(translateBackendError(t, err));
    } finally {
      setIsProbing(false);
    }
  }, [t]);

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
        if (!cancelled) setError(translateBackendError(t, err));
      });
    return () => {
      cancelled = true;
    };
  }, [items, t]);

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
      setError(t("errors.tauriRequired"));
      return;
    }
    const paths = await pickVideoFiles({
      multiple: true,
      title: t("tools.combine.dialogSelect"),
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
      title: t("tools.combine.dialogSave"),
      defaultPath,
      filters: [
        {
          name: t("common.dialogFilter.extVideo", { ext: ext.toUpperCase() }),
          extensions: [ext],
        },
      ],
    });
    if (!outputPath) return;

    setIsCombining(true);
    setProgress({ percent: 0, code: "tools.combine.progressStarting" });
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
      setError(translateBackendError(t, err));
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

  const progressText = progress ? translateProgress(t, progress) : null;

  return (
    <section className={styles.toolView}>
      <header className={styles.toolHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <Layers size={14} strokeWidth={2} />
            </span>
            <h1>{t("tools.combine.title")}</h1>
          </div>
          <p className={styles.muted}>{t("tools.combine.subtitle")}</p>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={() => void handleBrowse()}
            disabled={isCombining}
          >
            <Plus size={15} />
            <span>{t("tools.combine.addVideos")}</span>
          </button>
          {items.length > 0 && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={clearQueue}
              disabled={isCombining}
            >
              <Trash2 size={15} />
              <span>{t("common.clear")}</span>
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
        dialogTitle={t("tools.combine.dialogSelect")}
        title={
          items.length === 0
            ? t("tools.combine.dropzoneTitleEmpty")
            : t("tools.combine.dropzoneTitleHasItems")
        }
        activeTitle={t("tools.combine.dropzoneActive")}
        onFilesSelected={addPaths}
        onError={setError}
      />

      {items.length > 0 && (
        <div className={styles.queueSection}>
          <div className={styles.queueHeader}>
            <span className={styles.sectionLabel}>
              {t("tools.combine.queueLabel", { count: items.length })}
            </span>
            <span className={`${styles.muted} ${styles.small}`}>
              {t("tools.combine.reorderHint")}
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
                          aria-label={t("tools.combine.ariaDrag", {
                            fileName: item.info.fileName,
                          })}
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
                          aria-label={t("tools.combine.ariaMoveUp")}
                          disabled={idx === 0 || isCombining}
                          onClick={() => moveItem(idx, idx - 1)}
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          aria-label={t("tools.combine.ariaMoveDown")}
                          disabled={idx === items.length - 1 || isCombining}
                          onClick={() => moveItem(idx, idx + 1)}
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
                          aria-label={t("tools.combine.ariaRemove")}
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

      {isCombining && progress && progressText && (
        <ProgressBar
          percent={progress.percent}
          label={progressText.label}
          detail={progressText.detail}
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
              <strong>{t("tools.combine.success")}</strong>{" "}
              {t("common.inSecondsSize", {
                seconds: (result.elapsedMs / 1000).toFixed(2),
                size: formatBytes(result.outputSizeBytes, i18n.language),
              })}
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
            <span>{t("common.showInFolder")}</span>
          </button>
        </div>
      )}

      {plan && items.length > 0 && (
        <BottomBar
          ariaLabel={t("tools.combine.bottomBarAria")}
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
                  ? t("tools.combine.combining")
                  : items.length < 2
                    ? t("tools.combine.needMore")
                    : t("tools.combine.combineCount", { count: items.length })}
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
                  ? t("tools.combine.modeLossless")
                  : t("tools.combine.modeAuto")}
              </span>
              <span className={`${styles.pill} ${styles.pillNeutral}`}>
                {t("tools.combine.outputExt", {
                  ext: plan.outputExtension.toUpperCase(),
                })}
              </span>
              <span className={`${styles.muted} ${styles.small}`}>
                {t("tools.combine.estSize", {
                  size: formatBytes(plan.totalInputBytes, i18n.language),
                })}
                {plan.totalDurationSecs !== null
                  ? ` ${t("tools.combine.durationSuffix", {
                      duration: formatDuration(plan.totalDurationSecs),
                    })}`
                  : ""}
              </span>
            </div>
            <p className={styles.planReason}>
              {translateCombineReason(t, plan.reason)}
            </p>
          </div>
        </BottomBar>
      )}
    </section>
  );
}
