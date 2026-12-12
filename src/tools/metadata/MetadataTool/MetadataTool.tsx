import { useCallback, useMemo, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  Bookmark,
  CheckCircle2,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Tags,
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
  type ChapterMetadata,
  type CoverArtAction,
  type MetadataEntry,
  type ProgressUpdate,
  type SaveMetadataResult,
  type StreamMetadata,
  type VideoInfo,
  type VideoMetadata,
  VIDEO_EXTENSIONS,
  fileStem,
  formatBytes,
  probeVideos,
  readVideoMetadata,
  saveVideoMetadata,
} from "../../../lib/ffmpeg";
import { type SaveMode, resolveOutputDir } from "../../../lib/settings";
import type { ToolProps } from "../../types";
import { ChaptersPanel } from "../ChaptersPanel/ChaptersPanel";
import { ContainerTagsPanel } from "../ContainerTagsPanel/ContainerTagsPanel";
import { CoverArtPanel } from "../CoverArtPanel/CoverArtPanel";
import { StreamsPanel } from "../StreamsPanel/StreamsPanel";
import styles from "./MetadataTool.module.css";

type MetadataTab = "container" | "streams" | "chapters" | "cover";

function cloneMetadataState(meta: VideoMetadata) {
  return {
    formatTags: meta.formatTags.map((t) => ({ ...t })),
    streams: meta.streams.map((s) => ({
      ...s,
      tags: s.tags.map((t) => ({ ...t })),
      dispositions: [...s.dispositions],
    })),
    chapters: meta.chapters.map((c) => ({
      ...c,
      tags: c.tags.map((t) => ({ ...t })),
    })),
  };
}

export function MetadataTool({ ffmpegStatus, settings }: ToolProps) {
  const { t, i18n } = useTranslation();
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [sourceMeta, setSourceMeta] = useState<VideoMetadata | null>(null);

  // Editable draft state
  const [formatTags, setFormatTags] = useState<MetadataEntry[]>([]);
  const [streams, setStreams] = useState<StreamMetadata[]>([]);
  const [chapters, setChapters] = useState<ChapterMetadata[]>([]);
  const [coverAction, setCoverAction] = useState<CoverArtAction>({
    type: "keep",
  });
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MetadataTab>("container");
  const [saveMode, setSaveMode] = useState<SaveMode>(settings.defaultSaveMode);

  // Status state
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SaveMetadataResult | null>(null);

  const applyLoadedMetadata = useCallback((meta: VideoMetadata) => {
    setSourceMeta(meta);
    const cloned = cloneMetadataState(meta);
    setFormatTags(cloned.formatTags);
    setStreams(cloned.streams);
    setChapters(cloned.chapters);
    setCoverAction({ type: "keep" });
    setCoverPreviewUrl(null);
  }, []);

  const loadVideo = useCallback(
    async (paths: string[]) => {
      const first = paths[0];
      if (!first) return;
      setError(null);
      setResult(null);
      setIsLoading(true);
      try {
        const [[probed], meta] = await Promise.all([
          probeVideos([first]),
          readVideoMetadata(first),
        ]);
        if (probed) {
          setVideo(probed);
        }
        applyLoadedMetadata(meta);
      } catch (err) {
        setError(translateBackendError(t, err));
      } finally {
        setIsLoading(false);
      }
    },
    [applyLoadedMetadata, t],
  );

  const handleChangeVideo = async () => {
    if (!isTauri()) {
      setError(t("errors.tauriRequired"));
      return;
    }
    const paths = await pickVideoFiles({
      multiple: false,
      title: t("tools.metadataUi.dialogSelect"),
    });
    if (paths && paths.length > 0) {
      await loadVideo(paths);
    }
  };

  const handleClear = () => {
    setVideo(null);
    setSourceMeta(null);
    setFormatTags([]);
    setStreams([]);
    setChapters([]);
    setCoverAction({ type: "keep" });
    setCoverPreviewUrl(null);
    setResult(null);
    setError(null);
  };

  const handleReset = () => {
    if (!sourceMeta) return;
    applyLoadedMetadata(sourceMeta);
    setResult(null);
    setError(null);
  };

  const hasChanges = useMemo(() => {
    if (!sourceMeta) return false;
    if (coverAction.type !== "keep") return true;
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
  }, [sourceMeta, formatTags, streams, chapters, coverAction]);

  const handleSave = async () => {
    if (!video || !sourceMeta) return;
    setError(null);
    setResult(null);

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

    setIsSaving(true);
    setProgress({
      percent: 0,
      code: overwrite
        ? "tools.metadataUi.progressOverwrite"
        : "tools.metadataUi.progressNewFile",
    });

    try {
      const res = await saveVideoMetadata(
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
          coverArt: coverAction,
        },
        (update) => setProgress(update),
      );

      setResult(res);
      if (settings.autoRevealOutput) {
        void revealItemInDir(res.outputPath);
      }

      // Refresh metadata from disk after overwriting so the editor stays in sync
      if (res.overwritten) {
        try {
          const [[probed], refreshedMeta] = await Promise.all([
            probeVideos([res.outputPath]),
            readVideoMetadata(res.outputPath),
          ]);
          if (probed) setVideo(probed);
          applyLoadedMetadata(refreshedMeta);
        } catch {
          // Keep result banner even if refresh fails
        }
      }
    } catch (err) {
      setError(translateBackendError(t, err));
    } finally {
      setIsSaving(false);
      setProgress(null);
    }
  };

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

  const progressText = progress ? translateProgress(t, progress) : null;

  return (
    <section className={styles.toolView}>
      <header className={styles.toolHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <Tags size={14} strokeWidth={2} />
            </span>
            <h1>{t("tools.metadataUi.title")}</h1>
          </div>
          <p className={styles.muted}>{t("tools.metadataUi.subtitle")}</p>
        </div>

        {video && (
          <div className={styles.headerActions}>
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
          </div>
        )}
      </header>

      <FfmpegBanner ffmpegStatus={ffmpegStatus} />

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
              onClick={() => setActiveTab("container")}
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
              onClick={() => setActiveTab("streams")}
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
              onClick={() => setActiveTab("chapters")}
              disabled={isSaving}
            >
              <Bookmark size={14} />
              <span>{t("tools.metadataUi.tabChapters")}</span>
              <span className={styles.tabCount}>{chapters.length}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "cover"}
              className={`${styles.modeTab} ${activeTab === "cover" ? styles.modeTabActive : ""}`}
              onClick={() => setActiveTab("cover")}
              disabled={isSaving}
            >
              <ImageIcon size={14} />
              <span>{t("tools.metadataUi.tabCover")}</span>
              {(sourceMeta?.coverArt || coverAction.type === "replace") && (
                <span className={styles.tabDot} aria-hidden="true" />
              )}
            </button>
          </div>

          <div className={styles.panelCard}>
            {activeTab === "container" && (
              <ContainerTagsPanel
                tags={formatTags}
                disabled={isSaving}
                onChange={setFormatTags}
              />
            )}

            {activeTab === "streams" && (
              <StreamsPanel
                streams={streams}
                disabled={isSaving}
                onChange={setStreams}
              />
            )}

            {activeTab === "chapters" && (
              <ChaptersPanel
                chapters={chapters}
                durationSecs={video.durationSecs}
                disabled={isSaving}
                onChange={setChapters}
              />
            )}

            {activeTab === "cover" && (
              <CoverArtPanel
                existingCover={sourceMeta?.coverArt ?? null}
                action={coverAction}
                replacementPreviewUrl={coverPreviewUrl}
                disabled={isSaving}
                onChange={(nextAction, nextPreview) => {
                  setCoverAction(nextAction);
                  setCoverPreviewUrl(nextPreview);
                }}
                onError={setError}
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
              disabled={isSaving}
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
              disabled={isSaving}
            >
              <Save size={14} />
              <span>{t("common.overwriteOriginal")}</span>
            </button>
          </div>
        </BottomBar>
      )}
    </section>
  );
}
