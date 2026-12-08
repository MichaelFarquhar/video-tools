import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  Camera,
  CheckCircle2,
  Clock,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Images,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { FfmpegBanner } from "../../../components/FfmpegBanner/FfmpegBanner";
import { BottomBar } from "../../../components/layout/BottomBar/BottomBar";
import { ProgressBar } from "../../../components/ProgressBar/ProgressBar";
import { VideoCard } from "../../../components/VideoCard/VideoCard";
import {
  VideoDropzone,
  pickVideoFiles,
} from "../../../components/VideoDropzone/VideoDropzone";
import {
  type FrameExtractMode,
  type FrameExtractResult,
  type ImageFormat,
  type ProgressUpdate,
  type VideoInfo,
  extractFrames,
  fileStem,
  formatBytes,
  formatDuration,
  formatTimestamp,
  previewFrame,
  probeVideos,
} from "../../../lib/ffmpeg";
import { resolveOutputDir } from "../../../lib/settings";
import type { ToolProps } from "../../types";
import styles from "./ExtractFramesTool.module.css";

const IMAGE_FORMATS: { value: ImageFormat; label: string }[] = [
  { value: "png", label: "PNG (Lossless)" },
  { value: "jpg", label: "JPG (Compact)" },
  { value: "webp", label: "WebP (Modern)" },
];

const WIDTH_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Original" },
  { value: 1920, label: "1920px (1080p)" },
  { value: 1280, label: "1280px (720p)" },
  { value: 720, label: "720px" },
];

const TILE_WIDTH_OPTIONS = [240, 320, 480, 640] as const;

const GRID_PRESETS: { cols: number; rows: number; label: string }[] = [
  { cols: 3, rows: 3, label: "3×3" },
  { cols: 4, rows: 4, label: "4×4" },
  { cols: 5, rows: 4, label: "5×4" },
  { cols: 6, rows: 5, label: "6×5" },
];

const INTERVAL_PRESETS = [1, 2, 5, 10, 30] as const;

export function ExtractFramesTool({ ffmpegStatus, settings }: ToolProps) {
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [mode, setMode] = useState<FrameExtractMode>("single");
  const [format, setFormat] = useState<ImageFormat>(
    settings.defaultImageFormat,
  );
  const [maxWidth, setMaxWidth] = useState<number>(0);

  // Single frame state
  const [timestampSecs, setTimestampSecs] = useState<number>(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  // Interval state
  const [intervalSecs, setIntervalSecs] = useState<number>(5);

  // Contact sheet state
  const [columns, setColumns] = useState<number>(4);
  const [rows, setRows] = useState<number>(4);
  const [tileWidth, setTileWidth] = useState<number>(320);

  // Shared status state
  const [isProbing, setIsProbing] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FrameExtractResult | null>(null);

  const loadVideo = useCallback(async (paths: string[]) => {
    const first = paths[0];
    if (!first) return;
    setError(null);
    setResult(null);
    setIsProbing(true);
    try {
      const [probed] = await probeVideos([first]);
      if (probed) {
        setVideo(probed);
        const initialTs =
          probed.durationSecs && probed.durationSecs > 2
            ? Number(Math.min(1, probed.durationSecs * 0.1).toFixed(1))
            : 0;
        setTimestampSecs(initialTs);
        setPreviewUrl(probed.thumbnailDataUrl);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setIsProbing(false);
    }
  }, []);

  // Debounced live frame preview when scrubbing in Single Frame mode
  useEffect(() => {
    if (!video || mode !== "single" || !isTauri()) return;
    let cancelled = false;
    setIsPreviewLoading(true);

    const timer = window.setTimeout(() => {
      previewFrame(video.path, timestampSecs)
        .then((url) => {
          if (!cancelled) setPreviewUrl(url);
        })
        .catch(() => {
          // Keep last valid preview if seek fails near EOF
        })
        .finally(() => {
          if (!cancelled) setIsPreviewLoading(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [video, mode, timestampSecs]);

  const handleChangeVideo = async () => {
    if (!isTauri()) {
      setError("Run via `pnpm tauri dev` to access local files and FFmpeg.");
      return;
    }
    const paths = await pickVideoFiles({
      multiple: false,
      title: "Select a video file",
    });
    if (paths && paths.length > 0) {
      await loadVideo(paths);
    }
  };

  const handleClear = () => {
    setVideo(null);
    setPreviewUrl(null);
    setResult(null);
    setError(null);
  };

  const handleModeChange = (nextMode: FrameExtractMode) => {
    setMode(nextMode);
    setResult(null);
    setError(null);
    if (nextMode === "contact_sheet" && format === "png") {
      setFormat("jpg");
    }
  };

  const handleExport = async () => {
    if (!video) return;
    setError(null);
    setResult(null);

    const baseDir = resolveOutputDir(settings, video.path);
    const stem = fileStem(video.path);
    let outputPath: string | null = null;

    if (mode === "interval") {
      const selected = await open({
        title: "Choose folder for extracted frames",
        directory: true,
        defaultPath: baseDir || undefined,
      });
      if (!selected || Array.isArray(selected)) return;
      outputPath = selected;
    } else {
      const suffix = mode === "contact_sheet" ? "contact_sheet" : "frame";
      const defaultPath = baseDir
        ? `${baseDir}/${stem}_${suffix}.${format}`
        : `${stem}_${suffix}.${format}`;
      outputPath = await save({
        title:
          mode === "contact_sheet"
            ? "Save contact sheet"
            : "Save extracted frame",
        defaultPath,
        filters: [
          {
            name: `${format.toUpperCase()} Image`,
            extensions: [format],
          },
        ],
      });
      if (!outputPath) return;
    }

    setIsExtracting(true);
    setProgress({
      percent: mode === "single" ? null : 0,
      message:
        mode === "contact_sheet"
          ? "Starting contact sheet generation..."
          : mode === "interval"
            ? "Starting frame extraction..."
            : "Extracting frame...",
      detail: null,
    });
    try {
      const res = await extractFrames(
        {
          inputPath: video.path,
          mode,
          outputPath,
          format,
          timestampSecs: mode === "single" ? timestampSecs : undefined,
          intervalSecs: mode === "interval" ? intervalSecs : undefined,
          columns: mode === "contact_sheet" ? columns : undefined,
          rows: mode === "contact_sheet" ? rows : undefined,
          maxWidth:
            mode === "contact_sheet"
              ? tileWidth
              : maxWidth > 0
                ? maxWidth
                : undefined,
        },
        (update) => setProgress(update),
      );
      setResult(res);
      if (settings.autoRevealOutput) {
        void revealItemInDir(res.revealPath);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setIsExtracting(false);
      setProgress(null);
    }
  };

  const duration = video?.durationSecs ?? 0;
  const maxSeek =
    duration > 0 ? Math.max(0, Number((duration - 0.05).toFixed(1))) : 0;
  const estimatedIntervalFrames =
    duration > 0 && intervalSecs > 0
      ? Math.max(1, Math.floor(duration / intervalSecs))
      : null;
  const totalTiles = columns * rows;
  const estimatedSheetWidth = columns * tileWidth + (columns - 1) * 4 + 16;

  const canExport =
    video !== null &&
    !isExtracting &&
    !isProbing &&
    ffmpegStatus?.available !== false &&
    (mode !== "interval" || intervalSecs > 0) &&
    (mode !== "contact_sheet" ||
      (duration > 0 &&
        columns >= 1 &&
        columns <= 10 &&
        rows >= 1 &&
        rows <= 10));

  return (
    <section className={styles.toolView}>
      <header className={styles.toolHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <Images size={14} strokeWidth={2} />
            </span>
            <h1>Frame Grabber</h1>
          </div>
          <p className={styles.muted}>
            Capture crisp still frames, dump frames on an interval, or generate a
            contact sheet grid.
          </p>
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
              <span>Change Video</span>
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={handleClear}
              disabled={isExtracting}
            >
              <Trash2 size={15} />
              <span>Clear</span>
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
          dialogTitle="Select a video file"
          title="Drag & drop a video file here, or click to browse"
          activeTitle="Drop video to load"
          onFilesSelected={loadVideo}
          onError={setError}
        />
      ) : (
        <>
          <VideoCard info={video} />

          <div
            className={styles.modeTabs}
            role="tablist"
            aria-label="Extraction mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "single"}
              className={`${styles.modeTab} ${mode === "single" ? styles.modeTabActive : ""}`}
              onClick={() => handleModeChange("single")}
              disabled={isExtracting}
            >
              <Camera size={15} />
              <span>Single Frame</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "interval"}
              className={`${styles.modeTab} ${mode === "interval" ? styles.modeTabActive : ""}`}
              onClick={() => handleModeChange("interval")}
              disabled={isExtracting}
            >
              <Clock size={15} />
              <span>Interval Sequence</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "contact_sheet"}
              className={`${styles.modeTab} ${mode === "contact_sheet" ? styles.modeTabActive : ""}`}
              onClick={() => handleModeChange("contact_sheet")}
              disabled={isExtracting}
            >
              <LayoutGrid size={15} />
              <span>Contact Sheet</span>
            </button>
          </div>

          <div className={styles.panelCard}>
            {mode === "single" && (
              <div className={styles.singleLayout}>
                <div className={styles.previewBox}>
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt={`Frame at ${formatTimestamp(timestampSecs)}`}
                      className={styles.previewImg}
                    />
                  ) : (
                    <div className={styles.previewEmpty}>
                      <ImageIcon size={24} />
                      <span>Preview unavailable</span>
                    </div>
                  )}
                  {isPreviewLoading && (
                    <div className={styles.previewLoading}>
                      <Loader2 size={16} className={styles.spin} />
                    </div>
                  )}
                  <div className={styles.previewBadge}>
                    {formatTimestamp(timestampSecs)}
                  </div>
                </div>

                <div className={styles.scrubberBlock}>
                  <div className={styles.scrubberHeader}>
                    <span className={styles.fieldLabel}>Timestamp</span>
                    <span className={`${styles.muted} ${styles.small}`}>
                      {formatTimestamp(timestampSecs)} /{" "}
                      {formatDuration(video.durationSecs)}
                    </span>
                  </div>
                  <input
                    type="range"
                    className={styles.rangeSlider}
                    min={0}
                    max={maxSeek}
                    step={0.1}
                    value={Math.min(timestampSecs, maxSeek)}
                    onChange={(e) => setTimestampSecs(Number(e.target.value))}
                    disabled={isExtracting || maxSeek <= 0}
                  />
                  <div className={styles.scrubberControls}>
                    <div className={styles.presetRow}>
                      {[
                        { label: "Start", ratio: 0 },
                        { label: "25%", ratio: 0.25 },
                        { label: "50%", ratio: 0.5 },
                        { label: "75%", ratio: 0.75 },
                        { label: "End", ratio: 0.99 },
                      ].map((jump) => (
                        <button
                          key={jump.label}
                          type="button"
                          className={styles.chipBtn}
                          disabled={isExtracting || maxSeek <= 0}
                          onClick={() =>
                            setTimestampSecs(
                              Number((maxSeek * jump.ratio).toFixed(1)),
                            )
                          }
                        >
                          {jump.label}
                        </button>
                      ))}
                    </div>
                    <label className={styles.inlineNumber}>
                      <span className={`${styles.muted} ${styles.small}`}>
                        Sec:
                      </span>
                      <input
                        type="number"
                        className={`${styles.input} ${styles.compactInput}`}
                        min={0}
                        max={maxSeek || undefined}
                        step={0.1}
                        value={timestampSecs}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v >= 0) {
                            setTimestampSecs(
                              maxSeek > 0 ? Math.min(v, maxSeek) : v,
                            );
                          }
                        }}
                        disabled={isExtracting}
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {mode === "interval" && (
              <div className={styles.formSection}>
                <div className={styles.field}>
                  <label className={styles.fieldLabel} htmlFor="interval-secs">
                    Capture 1 frame every (seconds)
                  </label>
                  <div className={styles.presetInputRow}>
                    <input
                      id="interval-secs"
                      type="number"
                      className={`${styles.input} ${styles.compactInput}`}
                      min={0.1}
                      step={0.5}
                      value={intervalSecs}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v > 0) setIntervalSecs(v);
                      }}
                      disabled={isExtracting}
                    />
                    <div className={styles.presetRow}>
                      {INTERVAL_PRESETS.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          className={`${styles.chipBtn} ${intervalSecs === sec ? styles.chipBtnActive : ""}`}
                          onClick={() => setIntervalSecs(sec)}
                          disabled={isExtracting}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {estimatedIntervalFrames !== null && (
                  <p className={`${styles.muted} ${styles.small}`}>
                    Estimated output:{" "}
                    <strong>~{estimatedIntervalFrames}</strong>{" "}
                    {estimatedIntervalFrames === 1 ? "image" : "images"} saved
                    as{" "}
                    <code>
                      {fileStem(video.path)}_frame_0001.{format}
                    </code>
                    {estimatedIntervalFrames > 200
                      ? " (large export—consider a bigger interval)"
                      : ""}
                  </p>
                )}
              </div>
            )}

            {mode === "contact_sheet" && (
              <div className={styles.formSection}>
                <div className={styles.field}>
                  <span className={styles.fieldLabel}>Grid Layout</span>
                  <div className={styles.presetInputRow}>
                    <div className={styles.presetRow}>
                      {GRID_PRESETS.map((preset) => {
                        const active =
                          columns === preset.cols && rows === preset.rows;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            className={`${styles.chipBtn} ${active ? styles.chipBtnActive : ""}`}
                            onClick={() => {
                              setColumns(preset.cols);
                              setRows(preset.rows);
                            }}
                            disabled={isExtracting}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className={styles.gridDims}>
                      <label className={styles.inlineNumber}>
                        <span className={`${styles.muted} ${styles.small}`}>
                          Cols:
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
                          Rows:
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
                  {totalTiles} tiles evenly sampled across{" "}
                  {formatDuration(video.durationSecs)} · ~{estimatedSheetWidth}
                  px wide
                </p>
              </div>
            )}
          </div>
        </>
      )}

      {isExtracting && progress && (
        <ProgressBar
          percent={progress.percent}
          label={progress.message}
          detail={progress.detail}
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
                {result.mode === "contact_sheet"
                  ? `Contact sheet created (${result.frameCount} tiles)`
                  : result.mode === "interval"
                    ? `Extracted ${result.frameCount} ${result.frameCount === 1 ? "frame" : "frames"}`
                    : "Frame exported"}
              </strong>{" "}
              in {(result.elapsedMs / 1000).toFixed(2)}s —{" "}
              {formatBytes(result.totalSizeBytes)}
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
            <span>Show in Folder</span>
          </button>
        </div>
      )}

      {video && (
        <BottomBar
          ariaLabel="Export frames"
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
                  ? "Exporting..."
                  : mode === "single"
                    ? "Export Frame"
                    : mode === "interval"
                      ? "Export to Folder"
                      : "Generate Contact Sheet"}
              </span>
            </button>
          }
        >
          <div className={styles.optionsGroup}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Format</span>
              <select
                className={styles.input}
                value={format}
                onChange={(e) => setFormat(e.target.value as ImageFormat)}
                disabled={isExtracting}
              >
                {IMAGE_FORMATS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {mode === "contact_sheet" ? (
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Tile Width</span>
                <select
                  className={styles.input}
                  value={tileWidth}
                  onChange={(e) => setTileWidth(Number(e.target.value))}
                  disabled={isExtracting}
                >
                  {TILE_WIDTH_OPTIONS.map((w) => (
                    <option key={w} value={w}>
                      {w}px per tile
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Max Width</span>
                <select
                  className={styles.input}
                  value={maxWidth}
                  onChange={(e) => setMaxWidth(Number(e.target.value))}
                  disabled={isExtracting}
                >
                  {WIDTH_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </BottomBar>
      )}
    </section>
  );
}
