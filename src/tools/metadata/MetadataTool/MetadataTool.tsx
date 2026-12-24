import { useMemo } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  Bookmark,
  CheckCircle2,
  FilePlus2,
  FolderOpen,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Tags,
  Trash2,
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
import {
  type SaveMetadataResult,
  type VideoMetadata,
  VIDEO_EXTENSIONS,
  fileStem,
  formatBytes,
  readVideoMetadata,
  saveVideoMetadata,
} from "../../../lib/ffmpeg";
import { type SaveMode, resolveOutputDir } from "../../../lib/settings";
import { useAppDispatch, useAppSelector } from "../../../store/hooks";
import {
  clearMetadata,
  resetMetadataDraft,
  setMetadataActiveTab,
  setMetadataChapters,
  setMetadataFormatTags,
  setMetadataSaveMode,
  setMetadataSource,
  setMetadataStreams,
  setMetadataVideo,
} from "../../../store/slices/metadataSlice";
import type { ToolProps } from "../../types";
import { ChaptersPanel } from "../ChaptersPanel/ChaptersPanel";
import { ContainerTagsPanel } from "../ContainerTagsPanel/ContainerTagsPanel";
import { StreamsPanel } from "../StreamsPanel/StreamsPanel";
import styles from "./MetadataTool.module.css";

export function MetadataTool({ ffmpegStatus, settings }: ToolProps) {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();

  const {
    video: storedVideo,
    sourceMeta: storedSourceMeta,
    formatTags,
    streams,
    chapters,
    activeTab,
    saveMode: storedSaveMode,
  } = useAppSelector((state) => state.metadata);

  const saveMode: SaveMode = storedSaveMode ?? settings.defaultSaveMode;

  const job = useVideoJob<SaveMetadataResult>({
    autoRevealOutput: settings.autoRevealOutput,
  });

  const {
    video,
    extra: sourceMeta,
    isLoading,
    loadFromPaths: loadVideo,
    pickNewVideo: handleChangeVideo,
    refresh: refreshVideo,
    clear: handleClear,
  } = useSingleVideo<VideoMetadata>({
    dialogTitle: t("tools.metadataUi.dialogSelect"),
    video: storedVideo,
    extra: storedSourceMeta,
    onVideoChange: (next) => dispatch(setMetadataVideo(next)),
    onExtraChange: (next) => dispatch(setMetadataSource(next)),
    analyze: readVideoMetadata,
    onBeforeLoad: job.reset,
    onClear: () => {
      dispatch(clearMetadata());
      job.reset();
    },
    onError: job.setError,
  });

  const handleReset = () => {
    if (!sourceMeta) return;
    dispatch(resetMetadataDraft());
    job.reset();
  };

  const hasChanges = useMemo(() => {
    if (!sourceMeta) return false;
    if (JSON.stringify(formatTags) !== JSON.stringify(sourceMeta.formatTags)) {
      return true;
    }
    if (JSON.stringify(streams) !== JSON.stringify(sourceMeta.streams)) {
      return true;
    }
    if (JSON.stringify(chapters) !== JSON.stringify(sourceMeta.chapters)) {
      return true;
    }
    return false;
  }, [sourceMeta, formatTags, streams, chapters]);

  const handleSave = async () => {
    if (!video || !sourceMeta) return;
    job.reset();

    let outputPath: string | null = null;
    const overwrite = saveMode === "overwrite";

    if (!overwrite) {
      const baseDir = resolveOutputDir(settings, video.path);
      const stem = fileStem(video.path);
      const ext = video.extension || "mp4";
      const defaultPath = baseDir
        ? `${baseDir}/${stem}_edited.${ext}`
        : `${stem}_edited.${ext}`;

      outputPath = await save({
        title: t("tools.metadataUi.dialogSave"),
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
        code: overwrite
          ? "tools.metadataUi.progressOverwrite"
          : "tools.metadataUi.progressNewFile",
      },
      task: (onProgress) =>
        saveVideoMetadata(
          {
            inputPath: video.path,
            outputPath,
            overwrite,
            formatTags: formatTags.filter((tag) => tag.key.trim() !== ""),
            streams: streams
              .filter((s) => !s.isAttachedPic)
              .map((s) => ({
                index: s.index,
                tags: s.tags.filter((tag) => tag.key.trim() !== ""),
                dispositions: s.dispositions,
              })),
            chapters,
          },
          onProgress,
        ),
      onSuccess: async (res) => {
        // Refresh metadata from disk after overwriting so the editor stays in sync
        if (res.overwritten) {
          await refreshVideo(res.outputPath);
        }
      },
    });
  };

  const {
    isRunning: isSaving,
    progress,
    progressText,
    error,
    result,
    setError,
  } = job;

  const editableStreamCount = streams.filter((s) => !s.isAttachedPic).length;
  const populatedTagCount = formatTags.filter(
    (tag) => tag.key.trim() !== "",
  ).length;
  const canSave =
    video !== null &&
    sourceMeta !== null &&
    !isLoading &&
    !isSaving &&
    ffmpegStatus?.available !== false;

  return (
    <>
      {video && (
        <ModuleHeaderActions>
          {hasChanges && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={handleReset}
              disabled={isSaving}
              title={t("tools.metadataUi.resetTitle")}
            >
              <RotateCcw size={15} />
              <span>{t("common.reset")}</span>
            </button>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={() => void handleChangeVideo()}
            disabled={isSaving || isLoading}
          >
            <RefreshCw size={15} />
            <span>{t("common.changeVideo")}</span>
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnGhost}`}
            onClick={handleClear}
            disabled={isSaving || isLoading}
          >
            <Trash2 size={15} />
            <span>{t("common.clear")}</span>
          </button>
        </ModuleHeaderActions>
      )}

      {!video ? (
        <VideoDropzone
          multiple={false}
          disabled={isSaving}
          isProbing={isLoading}
          dialogTitle={t("tools.metadataUi.dropzoneDialog")}
          title={t("tools.metadataUi.dropzoneTitle")}
          activeTitle={t("tools.metadataUi.dropzoneActive")}
          onFilesSelected={loadVideo}
          onError={setError}
        />
      ) : (
        <>
          <VideoCard info={video} />

          <div
            className={styles.modeTabs}
            role="tablist"
            aria-label={t("tools.metadataUi.tabsAria")}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "container"}
              className={`${styles.modeTab} ${activeTab === "container" ? styles.modeTabActive : ""}`}
              onClick={() => dispatch(setMetadataActiveTab("container"))}
              disabled={isSaving}
            >
              <Tags size={14} />
              <span>{t("tools.metadataUi.tabContainer")}</span>
              <span className={styles.tabCount}>{populatedTagCount}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "streams"}
              className={`${styles.modeTab} ${activeTab === "streams" ? styles.modeTabActive : ""}`}
              onClick={() => dispatch(setMetadataActiveTab("streams"))}
              disabled={isSaving}
            >
              <Layers size={14} />
              <span>{t("tools.metadataUi.tabStreams")}</span>
              <span className={styles.tabCount}>{editableStreamCount}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "chapters"}
              className={`${styles.modeTab} ${activeTab === "chapters" ? styles.modeTabActive : ""}`}
              onClick={() => dispatch(setMetadataActiveTab("chapters"))}
              disabled={isSaving}
            >
              <Bookmark size={14} />
              <span>{t("tools.metadataUi.tabChapters")}</span>
              <span className={styles.tabCount}>{chapters.length}</span>
            </button>
          </div>

          <div className={styles.panelCard}>
            {activeTab === "container" && (
              <ContainerTagsPanel
                tags={formatTags}
                disabled={isSaving}
                onChange={(next) => dispatch(setMetadataFormatTags(next))}
              />
            )}

            {activeTab === "streams" && (
              <StreamsPanel
                streams={streams}
                disabled={isSaving}
                onChange={(next) => dispatch(setMetadataStreams(next))}
              />
            )}

            {activeTab === "chapters" && (
              <ChaptersPanel
                chapters={chapters}
                durationSecs={video.durationSecs}
                disabled={isSaving}
                onChange={(next) => dispatch(setMetadataChapters(next))}
              />
            )}
          </div>
        </>
      )}

      {isSaving && progress && progressText && (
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
                  ? t("tools.metadataUi.resultOverwritten")
                  : t("tools.metadataUi.resultNewFile")}
              </strong>{" "}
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

      {video && (
        <BottomBar
          ariaLabel={t("tools.metadataUi.bottomBarAria")}
          actions={
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void handleSave()}
              disabled={!canSave}
            >
              {isSaving ? (
                <Loader2 size={15} className={styles.spin} />
              ) : saveMode === "overwrite" ? (
                <Save size={15} />
              ) : (
                <FilePlus2 size={15} />
              )}
              <span>
                {isSaving
                  ? t("common.saving")
                  : saveMode === "overwrite"
                    ? t("common.overwriteOriginal")
                    : t("common.saveAsNewFile")}
              </span>
            </button>
          }
        >
          <SaveModeToggle
            value={saveMode}
            onChange={(next) => dispatch(setMetadataSaveMode(next))}
            disabled={isSaving}
          />
        </BottomBar>
      )}
    </>
  );
}
