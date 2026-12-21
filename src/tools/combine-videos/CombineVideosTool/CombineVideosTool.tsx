import { useCallback, useState } from "react";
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
import { useCancellableAsync } from "@hooks/useCancellableAsync";
import { usePointerReorder } from "@hooks/usePointerReorder";
import { useVideoJob } from "@hooks/useVideoJob";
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
} from "../../../i18n/messages";
import {
  type CombinePlan,
  type CombineResult,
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
  const [isProbing, setIsProbing] = useState(false);

  const job = useVideoJob<CombineResult>({
    autoRevealOutput: settings.autoRevealOutput,
  });

  const {
    isRunning: isCombining,
    progress,
    progressText,
    error,
    result,
    setError,
    clearResult,
  } = job;

  const moveItem = useCallback(
    (from: number, to: number) => {
      if (from === to) return;
      setItems((prev) => {
        if (to < 0 || to >= prev.length) return prev;
        const next = [...prev];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return next;
      });
      clearResult();
    },
    [clearResult],
  );

  // Pointer-based drag-to-reorder state (avoids WebView2 HTML5 drag conflict)
  const {
    dragIndex,
    targetIndex: overIndex,
    startReorder,
    registerRow,
  } = usePointerReorder<number>({
    mode: "index",
    disabled: isCombining,
    onReorder: moveItem,
  });

  const addPaths = useCallback(
    async (paths: string[]) => {
      job.reset();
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
    },
    [job, setError, t],
  );

  // Recompute Rust combine plan whenever queue changes
  const { data: plan } = useCancellableAsync<CombinePlan>(
    {
      enabled: items.length > 0,
      fetcher: () => planCombine(items.map((item) => item.info)),
      onError: (err) => setError(translateBackendError(t, err)),
    },
    [items],
  );

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    clearResult();
  };

  const clearQueue = () => {
    setItems([]);
    job.reset();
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
    job.reset();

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

    await job.run({
      initialProgress: { percent: 0, code: "tools.combine.progressStarting" },
      task: (onProgress) =>
        combineVideos(
          items.map((item) => item.info.path),
          outputPath,
          onProgress,
        ),
    });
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
                  ref={(el) => registerRow(idx, el)}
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
