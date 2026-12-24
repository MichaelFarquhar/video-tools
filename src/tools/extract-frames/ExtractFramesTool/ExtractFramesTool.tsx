import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Loader2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSingleVideo } from "@hooks/useSingleVideo";
import { useVideoJob } from "@hooks/useVideoJob";
import { ModuleHeaderActions } from "@views/ModuleView/ModuleView";
import { BottomBar } from "../../../components/layout/BottomBar/BottomBar";
import { ProgressBar } from "../../../components/ProgressBar/ProgressBar";
import { VideoCard } from "../../../components/VideoCard/VideoCard";
import { VideoDropzone } from "../../../components/VideoDropzone/VideoDropzone";
import { VideoHeaderActions } from "../../../components/VideoHeaderActions/VideoHeaderActions";
import {
  type FrameExtractResult,
  type ImageFormat,
  extractFrames,
  fileStem,
  formatBytes,
  formatDuration,
} from "../../../lib/ffmpeg";
import { resolveOutputDir } from "../../../lib/settings";
import { useAppDispatch, useAppSelector } from "../../../store/hooks";
import {
  clearExtractFrames,
  setExtractFramesColumns,
  setExtractFramesFormat,
  setExtractFramesGridPreset,
  setExtractFramesRows,
  setExtractFramesTileWidth,
  setExtractFramesVideo,
} from "../../../store/slices/extractFramesSlice";
import type { ToolProps } from "../../types";
import styles from "./ExtractFramesTool.module.css";

const IMAGE_FORMATS = [
  { value: "png", labelKey: "tools.frames.formatPng" },
  { value: "jpg", labelKey: "tools.frames.formatJpg" },
  { value: "webp", labelKey: "tools.frames.formatWebp" },
] as const satisfies readonly { value: ImageFormat; labelKey: string }[];

const TILE_WIDTH_OPTIONS = [240, 320, 480, 640] as const;

const GRID_PRESETS = [
  { cols: 3, rows: 3, labelKey: "tools.frames.preset3x3" },
  { cols: 4, rows: 4, labelKey: "tools.frames.preset4x4" },
  { cols: 5, rows: 4, labelKey: "tools.frames.preset5x4" },
  { cols: 6, rows: 5, labelKey: "tools.frames.preset6x5" },
] as const;

export function ExtractFramesTool({ ffmpegStatus, settings }: ToolProps) {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const {
    video: storedVideo,
    format: storedFormat,
    columns,
    rows,
    tileWidth,
  } = useAppSelector((state) => state.extractFrames);

  const format: ImageFormat =
    storedFormat ??
    (settings.defaultImageFormat === "png"
      ? "jpg"
      : settings.defaultImageFormat);

  const job = useVideoJob<FrameExtractResult>({
    autoRevealOutput: settings.autoRevealOutput,
    getRevealPath: (res) => res.revealPath,
  });

  const {
    video,
    isLoading: isProbing,
    loadFromPaths: loadVideo,
    pickNewVideo: handleChangeVideo,
    clear: handleClear,
  } = useSingleVideo({
    dialogTitle: t("tools.frames.dialogSelect"),
    video: storedVideo,
    onVideoChange: (next) => dispatch(setExtractFramesVideo(next)),
    onBeforeLoad: job.reset,
    onClear: () => {
      dispatch(clearExtractFrames());
      job.reset();
    },
    onError: job.setError,
  });

  const handleExport = async () => {
    if (!video) return;
    job.reset();

    const baseDir = resolveOutputDir(settings, video.path);
    const stem = fileStem(video.path);
    const defaultPath = baseDir
      ? `${baseDir}/${stem}_contact_sheet.${format}`
      : `${stem}_contact_sheet.${format}`;
    const outputPath = await save({
      title: t("tools.frames.dialogSheet"),
      defaultPath,
      filters: [
        {
          name: t("common.dialogFilter.extImage", {
            ext: format.toUpperCase(),
          }),
          extensions: [format],
        },
      ],
    });
    if (!outputPath) return;

    await job.run({
      initialProgress: {
        percent: 0,
        code: "tools.frames.progressSheet",
      },
      task: (onProgress) =>
        extractFrames(
          {
            inputPath: video.path,
            outputPath,
            format,
            columns,
            rows,
            maxWidth: tileWidth,
          },
          onProgress,
        ),
    });
  };

  const {
    isRunning: isExtracting,
    progress,
    progressText,
    error,
    result,
    setError,
  } = job;

  const duration = video?.durationSecs ?? 0;
  const totalTiles = columns * rows;
  const estimatedSheetWidth = columns * tileWidth + (columns - 1) * 4 + 16;

  const canExport =
    video !== null &&
    !isExtracting &&
    !isProbing &&
    ffmpegStatus?.available !== false &&
    duration > 0 &&
    columns >= 1 &&
    columns <= 10 &&
    rows >= 1 &&
    rows <= 10;

  return (
    <>
      {video && (
        <ModuleHeaderActions>
          <VideoHeaderActions
            onChangeVideo={() => void handleChangeVideo()}
            onClear={handleClear}
            disabled={isExtracting}
          />
        </ModuleHeaderActions>
      )}

      {!video ? (
        <VideoDropzone
          multiple={false}
          disabled={isExtracting}
          isProbing={isProbing}
          dialogTitle={t("tools.frames.dialogSelect")}
          title={t("tools.frames.dropzoneTitle")}
          activeTitle={t("tools.frames.dropzoneActive")}
          onFilesSelected={loadVideo}
          onError={setError}
        />
      ) : (
        <>
          <VideoCard info={video} />

          <div className={styles.panelCard}>
            <div className={styles.formSection}>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>
                  {t("tools.frames.gridLayout")}
                </span>
                <div className={styles.presetInputRow}>
                  <div className={styles.presetRow}>
                    {GRID_PRESETS.map((preset) => {
                      const active =
                        columns === preset.cols && rows === preset.rows;
                      return (
                        <button
                          key={preset.labelKey}
                          type="button"
                          className={`${styles.chipBtn} ${active ? styles.chipBtnActive : ""}`}
                          onClick={() => {
                            dispatch(
                              setExtractFramesGridPreset({
                                columns: preset.cols,
                                rows: preset.rows,
                              }),
                            );
                          }}
                          disabled={isExtracting}
                        >
                          {t(preset.labelKey)}
                        </button>
                      );
                    })}
                  </div>

                  <div className={styles.gridDims}>
                    <label className={styles.inlineNumber}>
                      <span className={`${styles.muted} ${styles.small}`}>
                        {t("tools.frames.cols")}
                      </span>
                      <input
                        type="number"
                        className={`${styles.input} ${styles.tinyInput}`}
                        min={1}
                        max={10}
                        value={columns}
                        onChange={(e) =>
                          dispatch(
                            setExtractFramesColumns(
                              Math.max(
                                1,
                                Math.min(10, Number(e.target.value) || 1),
                              ),
                            ),
                          )
                        }
                        disabled={isExtracting}
                      />
                    </label>
                    <span className={styles.muted}>×</span>
                    <label className={styles.inlineNumber}>
                      <span className={`${styles.muted} ${styles.small}`}>
                        {t("tools.frames.rows")}
                      </span>
                      <input
                        type="number"
                        className={`${styles.input} ${styles.tinyInput}`}
                        min={1}
                        max={10}
                        value={rows}
                        onChange={(e) =>
                          dispatch(
                            setExtractFramesRows(
                              Math.max(
                                1,
                                Math.min(10, Number(e.target.value) || 1),
                              ),
                            ),
                          )
                        }
                        disabled={isExtracting}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <p className={`${styles.muted} ${styles.small}`}>
                {t("tools.frames.sheetSummary", {
                  tiles: totalTiles,
                  duration: formatDuration(video.durationSecs),
                  width: estimatedSheetWidth,
                })}
              </p>
            </div>
          </div>
        </>
      )}

      {isExtracting && progress && progressText && (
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
                {t("tools.frames.resultSheet", { count: result.frameCount })}
              </strong>{" "}
              {t("common.inSecondsSize", {
                seconds: (result.elapsedMs / 1000).toFixed(2),
                size: formatBytes(result.totalSizeBytes, i18n.language),
              })}
              <div className={styles.resultPath} title={result.outputPath}>
                {result.outputPath}
              </div>
            </div>
          </div>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={() => void revealItemInDir(result.revealPath)}
          >
            <FolderOpen size={15} />
            <span>{t("common.showInFolder")}</span>
          </button>
        </div>
      )}

      {video && (
        <BottomBar
          ariaLabel={t("tools.frames.bottomBarAria")}
          actions={
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void handleExport()}
              disabled={!canExport}
            >
              {isExtracting ? (
                <Loader2 size={15} className={styles.spin} />
              ) : (
                <Download size={15} />
              )}
              <span>
                {isExtracting
                  ? t("common.exporting")
                  : t("tools.frames.generateSheet")}
              </span>
            </button>
          }
        >
          <div className={styles.optionsGroup}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t("common.format")}</span>
              <select
                className={styles.input}
                value={format}
                onChange={(e) =>
                  dispatch(
                    setExtractFramesFormat(e.target.value as ImageFormat),
                  )
                }
                disabled={isExtracting}
              >
                {IMAGE_FORMATS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                {t("tools.frames.tileWidth")}
              </span>
              <select
                className={styles.input}
                value={tileWidth}
                onChange={(e) =>
                  dispatch(setExtractFramesTileWidth(Number(e.target.value)))
                }
                disabled={isExtracting}
              >
                {TILE_WIDTH_OPTIONS.map((w) => (
                  <option key={w} value={w}>
                    {t("tools.frames.tileWidthOption", { n: w })}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </BottomBar>
      )}
    </>
  );
}
