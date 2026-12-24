import { useMemo } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  Bookmark,
  CheckCircle2,
  FilePlus2,
  FolderOpen,
  Layers,
  RotateCcw,
  Save,
  Tags,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSingleVideo } from "@hooks/useSingleVideo";
import { useVideoJob } from "@hooks/useVideoJob";
import { Alert } from "@ui/Alert/Alert";
import { Button } from "@ui/Button/Button";
import { Card } from "@ui/Card/Card";
import { type TabItem, Tabs } from "@ui/Tabs/Tabs";
import { ModuleHeaderActions } from "@views/ModuleView/ModuleView";
import { BottomBar } from "../../../components/layout/BottomBar/BottomBar";
import { ProgressBar } from "../../../components/ProgressBar/ProgressBar";
import { SaveModeToggle } from "../../../components/SaveModeToggle/SaveModeToggle";
import { VideoCard } from "../../../components/VideoCard/VideoCard";
import { VideoDropzone } from "../../../components/VideoDropzone/VideoDropzone";
import { VideoHeaderActions } from "../../../components/VideoHeaderActions/VideoHeaderActions";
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
  type MetadataTab,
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

  const metadataTabs: TabItem<MetadataTab>[] = [
    {
      id: "container",
      label: t("tools.metadataUi.tabContainer"),
      icon: <Tags size={14} />,
      count: populatedTagCount,
    },
    {
      id: "streams",
      label: t("tools.metadataUi.tabStreams"),
      icon: <Layers size={14} />,
      count: editableStreamCount,
    },
    {
      id: "chapters",
      label: t("tools.metadataUi.tabChapters"),
      icon: <Bookmark size={14} />,
      count: chapters.length,
    },
  ];

  return (
    <>
      {video && (
        <ModuleHeaderActions>
          {hasChanges && (
            <Button
              variant="ghost"
              icon={<RotateCcw size={15} />}
              onClick={handleReset}
              disabled={isSaving}
              title={t("tools.metadataUi.resetTitle")}
            >
              <span>{t("common.reset")}</span>
            </Button>
          )}
          <VideoHeaderActions
            onChangeVideo={() => void handleChangeVideo()}
            onClear={handleClear}
            disabled={isSaving || isLoading}
          />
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

          <Tabs
            tabs={metadataTabs}
            value={activeTab}
            onChange={(tab) => dispatch(setMetadataActiveTab(tab))}
            ariaLabel={t("tools.metadataUi.tabsAria")}
            disabled={isSaving}
            surface="surface"
          />

          <Card>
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
          </Card>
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
        <Alert variant="danger" role="alert">
          {error}
        </Alert>
      )}

      {result && (
        <Alert
          variant="success"
          icon={<CheckCircle2 size={18} />}
          action={
            <Button
              variant="secondary"
              icon={<FolderOpen size={15} />}
              onClick={() => void revealItemInDir(result.outputPath)}
            >
              <span>{t("common.showInFolder")}</span>
            </Button>
          }
        >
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
        </Alert>
      )}

      {video && (
        <BottomBar
          ariaLabel={t("tools.metadataUi.bottomBarAria")}
          actions={
            <Button
              variant="primary"
              loading={isSaving}
              icon={
                saveMode === "overwrite" ? (
                  <Save size={15} />
                ) : (
                  <FilePlus2 size={15} />
                )
              }
              onClick={() => void handleSave()}
              disabled={!canSave}
            >
              <span>
                {isSaving
                  ? t("common.saving")
                  : saveMode === "overwrite"
                    ? t("common.overwriteOriginal")
                    : t("common.saveAsNewFile")}
              </span>
            </Button>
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
