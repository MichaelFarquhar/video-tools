import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSingleVideo } from "@hooks/useSingleVideo";
import { useVideoJob } from "@hooks/useVideoJob";
import { ModuleHeaderActions } from "@views/ModuleView/ModuleView";
import { BottomBar } from "../../../components/layout/BottomBar/BottomBar";
import { ProgressBar } from "../../../components/ProgressBar/ProgressBar";
import { SaveModeToggle } from "../../../components/SaveModeToggle/SaveModeToggle";
import { VideoCard } from "../../../components/VideoCard/VideoCard";
import { VideoDropzone } from "../../../components/VideoDropzone/VideoDropzone";
import { VideoHeaderActions } from "../../../components/VideoHeaderActions/VideoHeaderActions";
import {
  type FixThumbnailsResult,
  type ThumbnailAnalysis,
  VIDEO_EXTENSIONS,
  analyzeThumbnails,
  fileStem,
  fixThumbnails,
  formatBytes,
  formatTimestamp,
} from "../../../lib/ffmpeg";
import { type SaveMode, resolveOutputDir } from "../../../lib/settings";
import { useAppDispatch, useAppSelector } from "../../../store/hooks";
import {
  clearFixThumbnails,
  setFixThumbnailsAnalysis,
  setFixThumbnailsSaveMode,
  setFixThumbnailsVideo,
} from "../../../store/slices/fixThumbnailsSlice";
import type { ToolProps } from "../../types";
import styles from "./FixThumbnailsTool.module.css";

export function FixThumbnailsTool({ ffmpegStatus, settings }: ToolProps) {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const {
    video: storedVideo,
    analysis: storedAnalysis,
    saveMode: storedSaveMode,
  } = useAppSelector((state) => state.fixThumbnails);

  const saveMode: SaveMode = storedSaveMode ?? settings.defaultSaveMode;

  const job = useVideoJob<FixThumbnailsResult>({
    autoRevealOutput: settings.autoRevealOutput,
  });

  const {
    video,
    extra: analysis,
    isLoading,
    loadFromPaths: loadVideo,
    pickNewVideo: handleChangeVideo,
    refresh: refreshVideo,
    clear: handleClear,
  } = useSingleVideo<ThumbnailAnalysis>({
    dialogTitle: t("tools.fixThumbnailsUi.dialogSelect"),
    video: storedVideo,
    extra: storedAnalysis,
    onVideoChange: (next) => dispatch(setFixThumbnailsVideo(next)),
    onExtraChange: (next) => dispatch(setFixThumbnailsAnalysis(next)),
    analyze: analyzeThumbnails,
    onBeforeLoad: job.reset,
    onClear: () => {
      dispatch(clearFixThumbnails());
      job.reset();
    },
    onError: job.setError,
  });

  const handleFix = async () => {
    if (!video || !analysis) return;
    job.reset();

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

    await job.run({
      initialProgress: {
        percent: 0,
        code: "progress.thumbnails.inspecting",
      },
      task: (onProgress) =>
        fixThumbnails(
          {
            inputPath: video.path,
            outputPath,
            overwrite,
          },
          onProgress,
        ),
      onSuccess: async (res) => {
        if (res.overwritten) {
          await refreshVideo(res.outputPath);
        }
      },
    });
  };

  const {
    isRunning: isFixing,
    progress,
    progressText,
    error,
    result,
    setError,
  } = job;

  const canFix =
    video !== null &&
    analysis !== null &&
    !isLoading &&
    !isFixing &&
    ffmpegStatus?.available !== false;

  return (
    <>
      {video && (
        <ModuleHeaderActions>
          <VideoHeaderActions
            onChangeVideo={() => void handleChangeVideo()}
            onClear={handleClear}
            disabled={isFixing || isLoading}
          />
        </ModuleHeaderActions>
      )}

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
          <SaveModeToggle
            value={saveMode}
            onChange={(next) => dispatch(setFixThumbnailsSaveMode(next))}
            disabled={isFixing}
          />

          <span className={styles.bottomMeta}>
            {t("tools.fixThumbnailsUi.metaLossless")}
          </span>
        </BottomBar>
      )}
    </>
  );
}
