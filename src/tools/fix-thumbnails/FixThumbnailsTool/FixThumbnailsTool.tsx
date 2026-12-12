import { useCallback, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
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
  type FixThumbnailsResult,
  type ProgressUpdate,
  type ThumbnailAnalysis,
  type VideoInfo,
  VIDEO_EXTENSIONS,
  analyzeThumbnails,
  fileStem,
  fixThumbnails,
  formatBytes,
  formatTimestamp,
  probeVideos,
} from "../../../lib/ffmpeg";
import { type SaveMode, resolveOutputDir } from "../../../lib/settings";
import type { ToolProps } from "../../types";
import styles from "./FixThumbnailsTool.module.css";

export function FixThumbnailsTool({ ffmpegStatus, settings }: ToolProps) {
  const { t, i18n } = useTranslation();
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [analysis, setAnalysis] = useState<ThumbnailAnalysis | null>(null);

  const [saveMode, setSaveMode] = useState<SaveMode>(settings.defaultSaveMode);

  const [isLoading, setIsLoading] = useState(false);
  const [isFixing, setIsFixing] = useState(false);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FixThumbnailsResult | null>(null);

  const loadVideo = useCallback(
    async (paths: string[]) => {
      const first = paths[0];
      if (!first) return;
      setError(null);
      setResult(null);
      setIsLoading(true);
      try {
        const [[probed], nextAnalysis] = await Promise.all([
          probeVideos([first]),
          analyzeThumbnails(first),
        ]);
        if (probed) {
          setVideo(probed);
        }
        setAnalysis(nextAnalysis);
      } catch (err) {
        setError(translateBackendError(t, err));
      } finally {
        setIsLoading(false);
      }
    },
    [t],
  );

  const handleChangeVideo = async () => {
    if (!isTauri()) {
      setError(t("errors.tauriRequired"));
      return;
    }
    const paths = await pickVideoFiles({
      multiple: false,
      title: t("tools.fixThumbnailsUi.dialogSelect"),
    });
    if (paths && paths.length > 0) {
      await loadVideo(paths);
    }
  };

  const handleClear = () => {
    setVideo(null);
    setAnalysis(null);
    setResult(null);
    setError(null);
  };

  const handleFix = async () => {
    if (!video || !analysis) return;
    setError(null);
    setResult(null);

    let outputPath: string | null = null;
    const overwrite = saveMode === "overwrite";

    if (!overwrite) {
      const baseDir = resolveOutputDir(settings, video.path);
      const stem = fileStem(video.path);
      const ext = video.extension || analysis.extension || "mp4";
      const defaultPath = baseDir
        ? `${baseDir}/${stem}_thumbnails.${ext}`
        : `${stem}_thumbnails.${ext}`;

      outputPath = await save({
        title: t("tools.fixThumbnailsUi.dialogSave"),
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

    setIsFixing(true);
    setProgress({
      percent: 0,
      code: "progress.thumbnails.inspecting",
    });

    try {
      const res = await fixThumbnails(
        {
          inputPath: video.path,
          outputPath,
          overwrite,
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
            analyzeThumbnails(res.outputPath),
          ]);
          if (probed) setVideo(probed);
          setAnalysis(refreshed);
        } catch {
          // Keep result banner even if refresh fails
        }
      }
    } catch (err) {
      setError(translateBackendError(t, err));
    } finally {
      setIsFixing(false);
      setProgress(null);
    }
  };

  const canFix =
    video !== null &&
    analysis !== null &&
    !isLoading &&
    !isFixing &&
    ffmpegStatus?.available !== false;

  const progressText = progress ? translateProgress(t, progress) : null;

  return (
    <section className={styles.toolView}>
      <header className={styles.toolHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <ImagePlus size={14} strokeWidth={2} />
            </span>
            <h1>{t("tools.fixThumbnailsUi.title")}</h1>
          </div>
          <p className={styles.muted}>{t("tools.fixThumbnailsUi.subtitle")}</p>
        </div>

        {video && (
          <div className={styles.headerActions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => void handleChangeVideo()}
              disabled={isFixing || isLoading}
            >
              <RefreshCw size={15} />
              <span>{t("common.changeVideo")}</span>
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={handleClear}
              disabled={isFixing || isLoading}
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
          disabled={isFixing}
          isProbing={isLoading}
          dialogTitle={t("tools.fixThumbnailsUi.dialogSelect")}
          title={t("tools.fixThumbnailsUi.dropzoneTitle")}
          activeTitle={t("tools.fixThumbnailsUi.dropzoneActive")}
          onFilesSelected={loadVideo}
          onError={setError}
        />
      ) : (
        <>
          <VideoCard info={video} />

          <div className={styles.panelCard}>
            <div className={styles.previewBox}>
              {analysis?.posterDataUrl ? (
                <img
                  src={analysis.posterDataUrl}
                  alt={t("tools.fixThumbnailsUi.posterAlt")}
                  className={styles.previewImg}
                />
              ) : (
                <div className={styles.previewEmpty}>
                  {isLoading ? (
                    <Loader2 size={22} className={styles.spin} />
                  ) : (
                    <ImageIcon size={24} />
                  )}
                  <span>
                    {isLoading
                      ? t("tools.fixThumbnailsUi.posterLoading")
                      : t("tools.fixThumbnailsUi.posterUnavailable")}
                  </span>
                </div>
              )}
              {analysis && (
                <span className={styles.previewBadge}>
                  {t("tools.fixThumbnailsUi.posterTime", {
                    time: formatTimestamp(analysis.posterTimestampSecs),
                  })}
                </span>
              )}
            </div>

            {analysis && (
              <div className={styles.checklist}>
                <p className={styles.checklistTitle}>
                  {t("tools.fixThumbnailsUi.planTitle")}
                </p>

                <div className={styles.checkItem}>
                  <Sparkles
                    size={16}
                    className={`${styles.checkIcon} ${analysis.hasCoverArt ? "" : styles.checkIconMuted}`}
                  />
                  <div className={styles.checkCopy}>
                    <span className={styles.checkLabel}>
                      {analysis.hasCoverArt
                        ? t("tools.fixThumbnailsUi.planReplaceCover")
                        : t("tools.fixThumbnailsUi.planEmbedCover")}
                    </span>
                    <p className={styles.checkHint}>
                      {t("tools.fixThumbnailsUi.planEmbedCoverHint")}
                    </p>
                  </div>
                </div>

                <div className={styles.checkItem}>
                  <ShieldCheck
                    size={16}
                    className={`${styles.checkIcon} ${analysis.willApplyFaststart ? "" : styles.checkIconMuted}`}
                  />
                  <div className={styles.checkCopy}>
                    <span className={styles.checkLabel}>
                      {analysis.willApplyFaststart
                        ? t("tools.fixThumbnailsUi.planFaststart")
                        : t("tools.fixThumbnailsUi.planFaststartSkip")}
                    </span>
                    <p className={styles.checkHint}>
                      {analysis.willApplyFaststart
                        ? t("tools.fixThumbnailsUi.planFaststartHint")
                        : t("tools.fixThumbnailsUi.planFaststartSkipHint")}
                    </p>
                  </div>
                </div>

                <div className={styles.checkItem}>
                  <Info
                    size={16}
                    className={`${styles.checkIcon} ${analysis.hasMarkOfTheWeb ? "" : styles.checkIconMuted}`}
                  />
                  <div className={styles.checkCopy}>
                    <span className={styles.checkLabel}>
                      {analysis.hasMarkOfTheWeb
                        ? t("tools.fixThumbnailsUi.planStripMotw")
                        : t("tools.fixThumbnailsUi.planMotwClean")}
                    </span>
                    <p className={styles.checkHint}>
                      {analysis.hasMarkOfTheWeb
                        ? t("tools.fixThumbnailsUi.planStripMotwHint")
                        : t("tools.fixThumbnailsUi.planMotwCleanHint")}
                    </p>
                  </div>
                </div>

                {analysis.explorerSoftWarning && (
                  <div className={styles.checkItem}>
                    <AlertTriangle
                      size={16}
                      className={`${styles.checkIcon} ${styles.checkIconWarn}`}
                    />
                    <div className={styles.checkCopy}>
                      <span className={styles.checkLabel}>
                        {t("tools.fixThumbnailsUi.planSoftWarning")}
                      </span>
                      <p className={styles.checkHint}>
                        {t("tools.fixThumbnailsUi.planSoftWarningHint", {
                          ext: analysis.extension.toUpperCase(),
                        })}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className={styles.losslessNote}>
              <ShieldCheck size={16} className={styles.checkIcon} />
              <p>{t("tools.fixThumbnailsUi.losslessNote")}</p>
            </div>
          </div>
        </>
      )}

      {isFixing && progress && progressText && (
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
                  ? t("tools.fixThumbnailsUi.resultOverwritten")
                  : t("tools.fixThumbnailsUi.resultSaved")}
              </strong>{" "}
              {t("tools.fixThumbnailsUi.resultDetails", {
                parts: [
                  result.appliedFaststart
                    ? t("tools.fixThumbnailsUi.resultFaststart")
                    : null,
                  result.strippedMarkOfTheWeb
                    ? t("tools.fixThumbnailsUi.resultMotw")
                    : null,
                  result.replacedCoverArt
                    ? t("tools.fixThumbnailsUi.resultCoverReplaced")
                    : t("tools.fixThumbnailsUi.resultCoverAdded"),
                ]
                  .filter(Boolean)
                  .join(", "),
              })}{" "}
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
          ariaLabel={t("tools.fixThumbnailsUi.bottomBarAria")}
          actions={
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void handleFix()}
              disabled={!canFix}
            >
              {isFixing ? (
                <Loader2 size={15} className={styles.spin} />
              ) : saveMode === "overwrite" ? (
                <Save size={15} />
              ) : (
                <FilePlus2 size={15} />
              )}
              <span>
                {isFixing
                  ? t("tools.fixThumbnailsUi.fixing")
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
              disabled={isFixing}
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
              disabled={isFixing}
            >
              <Save size={14} />
              <span>{t("common.overwriteOriginal")}</span>
            </button>
          </div>

          <span className={styles.bottomMeta}>
            {t("tools.fixThumbnailsUi.metaLossless")}
          </span>
        </BottomBar>
      )}
    </section>
  );
}
