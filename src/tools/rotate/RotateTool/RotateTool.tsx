import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  CheckCircle2,
  Crop,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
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
  translateProgress,
} from "../../../i18n/messages";
import {
  type ProgressUpdate,
  type RotateAnalysis,
  type RotateVideoResult,
  type RotationAngle,
  type VideoInfo,
  VIDEO_EXTENSIONS,
  analyzeRotation,
  fileStem,
  formatBytes,
  previewRotatedFrame,
  probeVideos,
  rotateVideo,
} from "../../../lib/ffmpeg";
import { type SaveMode, resolveOutputDir } from "../../../lib/settings";
import type { ToolProps } from "../../types";
import styles from "./RotateTool.module.css";

const ROTATION_OPTIONS = [
  {
    value: "ccw90",
    labelKey: "tools.rotateUi.ccw90",
    hintKey: "tools.rotateUi.ccw90Hint",
  },
  {
    value: "cw90",
    labelKey: "tools.rotateUi.cw90",
    hintKey: "tools.rotateUi.cw90Hint",
  },
  {
    value: "deg180",
    labelKey: "tools.rotateUi.deg180",
    hintKey: "tools.rotateUi.deg180Hint",
  },
] as const satisfies readonly {
  value: RotationAngle;
  labelKey: string;
  hintKey: string;
}[];

export function RotateTool({ ffmpegStatus, settings }: ToolProps) {
  const { t, i18n } = useTranslation();
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [analysis, setAnalysis] = useState<RotateAnalysis | null>(null);

  const [rotation, setRotation] = useState<RotationAngle>("cw90");
  const [removeBlackBars, setRemoveBlackBars] = useState(
    settings.autoCropBlackBars,
  );
  const [lossless, setLossless] = useState(settings.preferLosslessRotate);
  const [saveMode, setSaveMode] = useState<SaveMode>(settings.defaultSaveMode);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RotateVideoResult | null>(null);

  const loadVideo = useCallback(async (paths: string[]) => {
    const first = paths[0];
    if (!first) return;
    setError(null);
    setResult(null);
    setPreviewUrl(null);
    setIsLoading(true);
    try {
      const [[probed], nextAnalysis] = await Promise.all([
        probeVideos([first]),
        analyzeRotation(first),
      ]);
      if (probed) {
        setVideo(probed);
      }
      const shouldCrop = nextAnalysis.hasBlackBars && settings.autoCropBlackBars;
      setAnalysis(nextAnalysis);
      setRotation("cw90");
      setRemoveBlackBars(shouldCrop);
      setLossless(
        settings.preferLosslessRotate &&
          nextAnalysis.losslessSupported &&
          !shouldCrop,
      );
    } catch (err) {
      setError(translateBackendError(t, err));
    } finally {
      setIsLoading(false);
    }
  }, [settings.autoCropBlackBars, settings.preferLosslessRotate, t]);

  const activeCrop =
    removeBlackBars && analysis?.detectedCrop ? analysis.detectedCrop : null;

  // Render an exact FFmpeg preview frame whenever rotation or black-bar crop changes
  useEffect(() => {
    if (!video || !analysis || !isTauri()) return;
    let cancelled = false;
    setIsPreviewLoading(true);

    const timer = window.setTimeout(() => {
      previewRotatedFrame({
        inputPath: video.path,
        rotation,
        crop: activeCrop,
      })
        .then((url) => {
          if (!cancelled) setPreviewUrl(url);
        })
        .catch(() => {
          // Keep last valid preview if frame capture fails
        })
        .finally(() => {
          if (!cancelled) setIsPreviewLoading(false);
        });
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [video, analysis, rotation, activeCrop]);

  const handleChangeVideo = async () => {
    if (!isTauri()) {
      setError(t("errors.tauriRequired"));
      return;
    }
    const paths = await pickVideoFiles({
      multiple: false,
      title: t("tools.rotateUi.dialogSelect"),
    });
    if (paths && paths.length > 0) {
      await loadVideo(paths);
    }
  };

  const handleClear = () => {
    setVideo(null);
    setAnalysis(null);
    setPreviewUrl(null);
    setResult(null);
    setError(null);
  };

  const handleRotate = async () => {
    if (!video || !analysis) return;
    setError(null);
    setResult(null);

    let outputPath: string | null = null;
    const overwrite = saveMode === "overwrite";

    if (!overwrite) {
      const baseDir = resolveOutputDir(settings, video.path);
      const stem = fileStem(video.path);
      const ext = video.extension || "mp4";
      const defaultPath = baseDir
        ? `${baseDir}/${stem}_rotated.${ext}`
        : `${stem}_rotated.${ext}`;

      outputPath = await save({
        title: t("tools.rotateUi.dialogSave"),
        defaultPath,
        filters: [
          {
            name: t("common.dialogFilter.extVideo", {
              ext: ext.toUpperCase(),
            }),
            extensions: [ext],
          },
          {
            name: t("common.dialogFilter.allSupportedVideos"),
            extensions: [...VIDEO_EXTENSIONS],
          },
        ],
      });
      if (!outputPath) return;
    }

    const useLossless =
      lossless && activeCrop === null && analysis.losslessSupported;

    setIsRotating(true);
    setProgress({
      percent: 0,
      code: useLossless
        ? "tools.rotateUi.progressLossless"
        : activeCrop
          ? "tools.rotateUi.progressCropRotate"
          : "tools.rotateUi.progressRotate",
    });

    try {
      const res = await rotateVideo(
        {
          inputPath: video.path,
          outputPath,
          overwrite,
          rotation,
          crop: activeCrop,
          lossless: useLossless,
        },
        (update) => setProgress(update),
      );
      setResult(res);
      if (settings.autoRevealOutput) {
        void revealItemInDir(res.outputPath);
      }

      if (res.overwritten) {
        try {
          const [[probed], refreshed] = await Promise.all([
            probeVideos([res.outputPath]),
            analyzeRotation(res.outputPath),
          ]);
          const shouldCrop =
            refreshed.hasBlackBars && settings.autoCropBlackBars;
          if (probed) setVideo(probed);
          setAnalysis(refreshed);
          setRemoveBlackBars(shouldCrop);
          setLossless(
            settings.preferLosslessRotate &&
              refreshed.losslessSupported &&
              !shouldCrop,
          );
        } catch {
          // Keep result banner even if refresh fails
        }
      }
    } catch (err) {
      setError(translateBackendError(t, err));
    } finally {
      setIsRotating(false);
      setProgress(null);
    }
  };

  const baseWidth = activeCrop
    ? activeCrop.width
    : (analysis?.displayWidth ?? 0);
  const baseHeight = activeCrop
    ? activeCrop.height
    : (analysis?.displayHeight ?? 0);
  const swapsAxes = rotation === "cw90" || rotation === "ccw90";
  const outputWidth = swapsAxes ? baseHeight : baseWidth;
  const outputHeight = swapsAxes ? baseWidth : baseHeight;

  const effectiveLossless =
    lossless && activeCrop === null && (analysis?.losslessSupported ?? false);

  const canRotate =
    video !== null &&
    analysis !== null &&
    !isLoading &&
    !isRotating &&
    ffmpegStatus?.available !== false &&
    (rotation !== "none" || activeCrop !== null);

  const progressText = progress ? translateProgress(t, progress) : null;

  return (
    <section className={styles.toolView}>
      <header className={styles.toolHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <RotateCw size={14} strokeWidth={2} />
            </span>
            <h1>{t("tools.rotateUi.title")}</h1>
          </div>
          <p className={styles.muted}>{t("tools.rotateUi.subtitle")}</p>
        </div>

        {video && (
          <div className={styles.headerActions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => void handleChangeVideo()}
              disabled={isRotating || isLoading}
            >
              <RefreshCw size={15} />
              <span>{t("common.changeVideo")}</span>
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={handleClear}
              disabled={isRotating || isLoading}
            >
              <Trash2 size={15} />
              <span>{t("common.clear")}</span>
            </button>
          </div>
        )}
      </header>

      <FfmpegBanner ffmpegStatus={ffmpegStatus} />

      {!video ? (
        <VideoDropzone
          multiple={false}
          disabled={isRotating}
          isProbing={isLoading}
          dialogTitle={t("tools.rotateUi.dialogSelect")}
          title={t("tools.rotateUi.dropzoneTitle")}
          activeTitle={t("tools.rotateUi.dropzoneActive")}
          onFilesSelected={loadVideo}
          onError={setError}
        />
      ) : (
        <>
          <VideoCard info={video} />

          <div className={styles.panelCard}>
            <div className={styles.previewBox}>
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={t("tools.rotateUi.previewAlt")}
                  className={styles.previewImg}
                />
              ) : (
                <div className={styles.previewEmpty}>
                  {isPreviewLoading ? (
                    <Loader2 size={22} className={styles.spin} />
                  ) : (
                    <ImageIcon size={24} />
                  )}
                  <span>
                    {isPreviewLoading
                      ? t("tools.rotateUi.previewRendering")
                      : t("tools.rotateUi.previewUnavailable")}
                  </span>
                </div>
              )}

              {isPreviewLoading && previewUrl && (
                <div className={styles.previewLoading}>
                  <Loader2 size={16} className={styles.spin} />
                </div>
              )}

              {outputWidth > 0 && outputHeight > 0 && (
                <div className={styles.previewBadge}>
                  {t("tools.rotateUi.previewDims", {
                    w: outputWidth,
                    h: outputHeight,
                  })}
                  {activeCrop ? ` ${t("tools.rotateUi.barsRemoved")}` : ""}
                </div>
              )}
            </div>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>
                {t("tools.rotateUi.rotation")}
              </span>
              <div
                className={styles.rotationGrid}
                role="radiogroup"
                aria-label={t("tools.rotateUi.rotationAria")}
              >
                {ROTATION_OPTIONS.map((opt) => {
                  const active = rotation === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`${styles.rotationCard} ${active ? styles.rotationCardActive : ""}`}
                      onClick={() => {
                        setRotation(opt.value);
                        setResult(null);
                      }}
                      disabled={isRotating}
                    >
                      <span className={styles.rotationIcon}>
                        {opt.value === "ccw90" ? (
                          <RotateCcw size={16} />
                        ) : opt.value === "cw90" ? (
                          <RotateCw size={16} />
                        ) : (
                          <RefreshCw size={16} />
                        )}
                      </span>
                      <span className={styles.rotationCopy}>
                        <span className={styles.rotationTitle}>
                          {t(opt.labelKey)}
                        </span>
                        <span className={styles.rotationHint}>
                          {t(opt.hintKey)}
                        </span>
                      </span>
                    </button>
                  );
                })}

                {analysis?.hasBlackBars && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={rotation === "none"}
                    className={`${styles.rotationCard} ${rotation === "none" ? styles.rotationCardActive : ""}`}
                    onClick={() => {
                      setRotation("none");
                      setRemoveBlackBars(true);
                      setResult(null);
                    }}
                    disabled={isRotating}
                  >
                    <span className={styles.rotationIcon}>
                      <Crop size={16} />
                    </span>
                    <span className={styles.rotationCopy}>
                      <span className={styles.rotationTitle}>
                        {t("tools.rotateUi.cropOnly")}
                      </span>
                      <span className={styles.rotationHint}>
                        {t("tools.rotateUi.cropOnlyHint")}
                      </span>
                    </span>
                  </button>
                )}
              </div>
            </div>

            {analysis && (
              <div className={styles.optionsRow}>
                {analysis.hasBlackBars && analysis.detectedCrop ? (
                  <div className={styles.cropCard}>
                    <div className={styles.cropCopy}>
                      <div className={styles.cropTitleRow}>
                        <span className={styles.pillHighlight}>
                          <Sparkles size={11} />
                          <span>{t("tools.rotateUi.cropDetected")}</span>
                        </span>
                        <span className={styles.dimSummary}>
                          {analysis.displayWidth}×{analysis.displayHeight} →{" "}
                          <strong>
                            {outputWidth}×{outputHeight}
                          </strong>
                        </span>
                      </div>
                      <p className={styles.cropDesc}>
                        {t("tools.rotateUi.cropDescription", {
                          w: analysis.detectedCrop.width,
                          h: analysis.detectedCrop.height,
                        })}
                      </p>
                    </div>

                    <button
                      type="button"
                      className={`${styles.toggleBtn} ${removeBlackBars ? styles.toggleBtnActive : ""}`}
                      onClick={() => {
                        setRemoveBlackBars((prev) => {
                          const next = !prev;
                          if (!next && rotation === "none") {
                            setRotation("cw90");
                          }
                          return next;
                        });
                        setResult(null);
                      }}
                      disabled={isRotating}
                      aria-pressed={removeBlackBars}
                    >
                      <Crop size={14} />
                      <span>
                        {removeBlackBars
                          ? t("tools.rotateUi.cropRemoving")
                          : t("tools.rotateUi.cropKeep")}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className={styles.modeCard}>
                    <div className={styles.cropCopy}>
                      <div className={styles.cropTitleRow}>
                        <span className={styles.pillNeutral}>
                          {analysis.isVertical
                            ? t("tools.rotateUi.frameVertical")
                            : t("tools.rotateUi.frameStandard")}
                        </span>
                        <span className={styles.dimSummary}>
                          {analysis.displayWidth}×{analysis.displayHeight} →{" "}
                          <strong>
                            {outputWidth}×{outputHeight}
                          </strong>
                        </span>
                      </div>
                      <p className={styles.cropDesc}>
                        {t("tools.rotateUi.frameNoBars")}
                      </p>
                    </div>

                    {analysis.losslessSupported && (
                      <div
                        className={styles.saveModeToggle}
                        role="radiogroup"
                        aria-label={t("tools.rotateUi.methodAria")}
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={lossless}
                          className={`${styles.saveModeBtn} ${lossless ? styles.saveModeBtnActive : ""}`}
                          onClick={() => setLossless(true)}
                          disabled={isRotating}
                        >
                          {t("tools.rotateUi.methodLossless")}
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={!lossless}
                          className={`${styles.saveModeBtn} ${!lossless ? styles.saveModeBtnActive : ""}`}
                          onClick={() => setLossless(false)}
                          disabled={isRotating}
                        >
                          {t("tools.rotateUi.methodReencode")}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {isRotating && progress && progressText && (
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
              <strong>
                {result.overwritten
                  ? t("tools.rotateUi.resultOverwritten")
                  : t("tools.rotateUi.resultSaved")}
              </strong>{" "}
              ({result.outputWidth}×{result.outputHeight}
              {result.blackBarsRemoved
                ? t("tools.rotateUi.resultBarsRemoved")
                : result.lossless
                  ? t("tools.rotateUi.resultLossless")
                  : ""}
              ){" "}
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

      {video && analysis && (
        <BottomBar
          ariaLabel={t("tools.rotateUi.bottomBarAria")}
          actions={
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void handleRotate()}
              disabled={!canRotate}
            >
              {isRotating ? (
                <Loader2 size={15} className={styles.spin} />
              ) : saveMode === "overwrite" ? (
                <Save size={15} />
              ) : (
                <FilePlus2 size={15} />
              )}
              <span>
                {isRotating
                  ? t("tools.rotateUi.rotating")
                  : saveMode === "overwrite"
                    ? t("common.overwriteOriginal")
                    : t("common.saveAsNewFile")}
              </span>
            </button>
          }
        >
          <div
            className={styles.saveModeToggle}
            role="radiogroup"
            aria-label={t("common.outputDestination")}
          >
            <button
              type="button"
              role="radio"
              aria-checked={saveMode === "new_file"}
              className={`${styles.saveModeBtn} ${saveMode === "new_file" ? styles.saveModeBtnActive : ""}`}
              onClick={() => setSaveMode("new_file")}
              disabled={isRotating}
            >
              <FilePlus2 size={14} />
              <span>{t("common.saveAsNewFile")}</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={saveMode === "overwrite"}
              className={`${styles.saveModeBtn} ${saveMode === "overwrite" ? styles.saveModeBtnDanger : ""}`}
              onClick={() => setSaveMode("overwrite")}
              disabled={isRotating}
            >
              <Save size={14} />
              <span>{t("common.overwriteOriginal")}</span>
            </button>
          </div>

          <span className={styles.bottomMeta}>
            {outputWidth}×{outputHeight}
            {" "}
            {activeCrop
              ? t("tools.rotateUi.metaCropped")
              : effectiveLossless
                ? t("tools.rotateUi.metaLossless")
                : t("tools.rotateUi.metaReencode")}
          </span>
        </BottomBar>
      )}
    </section>
  );
}
