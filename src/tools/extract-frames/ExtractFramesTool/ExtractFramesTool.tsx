import { useCallback, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  CheckCircle2,
  Download,
  FolderOpen,
  LayoutGrid,
  Loader2,
  RefreshCw,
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
  type FrameExtractResult,
  type ImageFormat,
  type ProgressUpdate,
  type VideoInfo,
  extractFrames,
  fileStem,
  formatBytes,
  formatDuration,
  probeVideos,
} from "../../../lib/ffmpeg";
import { resolveOutputDir } from "../../../lib/settings";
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
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [format, setFormat] = useState<ImageFormat>(
    settings.defaultImageFormat === "png"
      ? "jpg"
      : settings.defaultImageFormat,
  );
  const [columns, setColumns] = useState<number>(4);
  const [rows, setRows] = useState<number>(4);
  const [tileWidth, setTileWidth] = useState<number>(320);
  const [isProbing, setIsProbing] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FrameExtractResult | null>(null);

  const loadVideo = useCallback(
    async (paths: string[]) => {
      const first = paths[0];
      if (!first) return;
      setError(null);
      setResult(null);
      setIsProbing(true);
      try {
        const [probed] = await probeVideos([first]);
        if (probed) {
          setVideo(probed);
        }
      } catch (err) {
        setError(translateBackendError(t, err));
      } finally {
        setIsProbing(false);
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
      title: t("tools.frames.dialogSelect"),
    });
    if (paths && paths.length > 0) {
      await loadVideo(paths);
    }
  };

  const handleClear = () => {
    setVideo(null);
    setResult(null);
    setError(null);
  };

  const handleExport = async () => {
    if (!video) return;
    setError(null);
    setResult(null);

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

    setIsExtracting(true);
    setProgress({
      percent: 0,
      code: "tools.frames.progressSheet",
    });
    try {
      const res = await extractFrames(
        {
          inputPath: video.path,
          outputPath,
          format,
          columns,
          rows,
          maxWidth: tileWidth,
        },
        (update) => setProgress(update),
      );
      setResult(res);
      if (settings.autoRevealOutput) {
        void revealItemInDir(res.revealPath);
      }
    } catch (err) {
      setError(translateBackendError(t, err));
    } finally {
      setIsExtracting(false);
      setProgress(null);
    }
  };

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

  const progressText = progress ? translateProgress(t, progress) : null;

  return (
    <section className={styles.toolView}>
      <header className={styles.toolHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <LayoutGrid size={14} strokeWidth={2} />
            </span>
            <h1>{t("tools.frames.title")}</h1>
          </div>
          <p className={styles.muted}>{t("tools.frames.subtitle")}</p>
        </div>
        {video && (
          <div className={styles.headerActions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => void handleChangeVideo()}
              disabled={isExtracting}
            >
              <RefreshCw size={15} />
              <span>{t("common.changeVideo")}</span>
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={handleClear}
              disabled={isExtracting}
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
                            setColumns(preset.cols);
                            setRows(preset.rows);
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
                          setColumns(
                            Math.max(
                              1,
                              Math.min(10, Number(e.target.value) || 1),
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
                          setRows(
                            Math.max(
                              1,
                              Math.min(10, Number(e.target.value) || 1),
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
                onChange={(e) => setFormat(e.target.value as ImageFormat)}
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
                onChange={(e) => setTileWidth(Number(e.target.value))}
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
    </section>
  );
}
