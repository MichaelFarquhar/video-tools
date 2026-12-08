import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  CheckCircle2,
  Film,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
  Volume2,
  VolumeX,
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
  type CreatePreviewResult,
  type PreviewPlan,
  type ProgressUpdate,
  type VideoInfo,
  createPreview,
  fileStem,
  formatBytes,
  formatDuration,
  formatTimestamp,
  planPreview,
  probeVideos,
} from "../../../lib/ffmpeg";
import { type PreviewFormat, resolveOutputDir } from "../../../lib/settings";
import type { ToolProps } from "../../types";
import styles from "./PreviewCreatorTool.module.css";

const PREVIEW_LENGTH_PRESETS = [10, 15, 30, 60] as const;
const SEGMENT_LENGTH_PRESETS = [1, 2, 3, 5] as const;

const OUTPUT_FORMATS: { value: PreviewFormat; label: string }[] = [
  { value: "mp4", label: "MP4 (H.264 / Universal)" },
  { value: "mkv", label: "MKV (H.264)" },
  { value: "webm", label: "WebM (VP9)" },
];

export function PreviewCreatorTool({ ffmpegStatus, settings }: ToolProps) {
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [totalDurationSecs, setTotalDurationSecs] = useState<number>(15);
  const [segmentDurationSecs, setSegmentDurationSecs] = useState<number>(3);
  const [outputFormat, setOutputFormat] = useState<PreviewFormat>(
    settings.defaultPreviewFormat,
  );
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);

  const [plan, setPlan] = useState<PreviewPlan | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const [isProbing, setIsProbing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreatePreviewResult | null>(null);

  const loadVideo = useCallback(async (paths: string[]) => {
    const first = paths[0];
    if (!first) return;
    setError(null);
    setResult(null);
    setPlan(null);
    setPlanError(null);
    setIsProbing(true);
    try {
      const [probed] = await probeVideos([first]);
      if (probed) {
        setVideo(probed);
        const dur = probed.durationSecs;
        if (dur && dur > 0) {
          const defaultTotal = dur >= 15 ? 15 : Math.max(1, Math.floor(dur));
          const defaultSeg = defaultTotal >= 3 ? 3 : Math.max(0.5, Number((defaultTotal / 3).toFixed(1)));
          setTotalDurationSecs(defaultTotal);
          setSegmentDurationSecs(defaultSeg);
        }
        setIncludeAudio(probed.audioCodec !== null);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setIsProbing(false);
    }
  }, []);

  // Recompute preview segment plan in Rust whenever video or durations change
  useEffect(() => {
    const dur = video?.durationSecs;
    if (!video || !dur || dur <= 0) {
      setPlan(null);
      setPlanError(
        video ? "Could not determine video duration for this file." : null,
      );
      return;
    }

    let cancelled = false;
    planPreview(dur, totalDurationSecs, segmentDurationSecs)
      .then((nextPlan) => {
        if (!cancelled) {
          setPlan(nextPlan);
          setPlanError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPlan(null);
          setPlanError(String(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [video, totalDurationSecs, segmentDurationSecs]);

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
    setPlan(null);
    setPlanError(null);
    setResult(null);
    setError(null);
  };

  const handleCreatePreview = async () => {
    if (!video || !plan) return;
    setError(null);
    setResult(null);

    const baseDir = resolveOutputDir(settings, video.path);
    const stem = fileStem(video.path);
    const defaultName = `${stem}_preview.${outputFormat}`;
    const defaultPath = baseDir ? `${baseDir}/${defaultName}` : defaultName;

    const outputPath = await save({
      title: "Save preview video",
      defaultPath,
      filters: [
        {
          name: `${outputFormat.toUpperCase()} Video`,
          extensions: [outputFormat],
        },
      ],
    });
    if (!outputPath) return;

    setIsCreating(true);
    setProgress({
      percent: 0,
      message: "Starting preview creation...",
      detail: null,
    });
    try {
      const res = await createPreview(
        {
          inputPath: video.path,
          outputPath,
          totalDurationSecs,
          segmentDurationSecs,
          includeAudio: hasAudio && includeAudio,
        },
        (update) => setProgress(update),
      );
      setResult(res);
      if (settings.autoRevealOutput) {
        void revealItemInDir(res.outputPath);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setIsCreating(false);
      setProgress(null);
    }
  };

  const sourceDuration = video?.durationSecs ?? 0;
  const hasAudio = video?.audioCodec !== null;

  const canCreate =
    video !== null &&
    plan !== null &&
    planError === null &&
    !isCreating &&
    !isProbing &&
    ffmpegStatus?.available !== false;

  return (
    <section className={styles.toolView}>
      <header className={styles.toolHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <Film size={14} strokeWidth={2} />
            </span>
            <h1>Preview Creator</h1>
          </div>
          <p className={styles.muted}>
            Stitch evenly distributed segments across a video into a compact
            highlight preview.
          </p>
        </div>
        {video && (
          <div className={styles.headerActions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => void handleChangeVideo()}
              disabled={isCreating}
            >
              <RefreshCw size={15} />
              <span>Change Video</span>
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={handleClear}
              disabled={isCreating}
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
          disabled={isCreating}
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

          <div className={styles.panelCard}>
            <div className={styles.controlsGrid}>
              <div className={styles.field}>
                <label
                  className={styles.fieldLabel}
                  htmlFor="preview-total-secs"
                >
                  Preview Length (seconds)
                </label>
                <div className={styles.presetInputRow}>
                  <input
                    id="preview-total-secs"
                    type="number"
                    className={`${styles.input} ${styles.compactInput}`}
                    min={1}
                    max={sourceDuration > 0 ? Math.floor(sourceDuration) : undefined}
                    step={1}
                    value={totalDurationSecs}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        setTotalDurationSecs(v);
                        setResult(null);
                      }
                    }}
                    disabled={isCreating}
                  />
                  <div className={styles.presetRow}>
                    {PREVIEW_LENGTH_PRESETS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`${styles.chipBtn} ${totalDurationSecs === sec ? styles.chipBtnActive : ""}`}
                        onClick={() => {
                          setTotalDurationSecs(sec);
                          setResult(null);
                        }}
                        disabled={
                          isCreating ||
                          (sourceDuration > 0 && sec > sourceDuration)
                        }
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className={styles.field}>
                <label
                  className={styles.fieldLabel}
                  htmlFor="preview-segment-secs"
                >
                  Segment Length (seconds)
                </label>
                <div className={styles.presetInputRow}>
                  <input
                    id="preview-segment-secs"
                    type="number"
                    className={`${styles.input} ${styles.compactInput}`}
                    min={0.5}
                    max={totalDurationSecs}
                    step={0.5}
                    value={segmentDurationSecs}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        setSegmentDurationSecs(v);
                        setResult(null);
                      }
                    }}
                    disabled={isCreating}
                  />
                  <div className={styles.presetRow}>
                    {SEGMENT_LENGTH_PRESETS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`${styles.chipBtn} ${segmentDurationSecs === sec ? styles.chipBtnActive : ""}`}
                        onClick={() => {
                          setSegmentDurationSecs(sec);
                          setResult(null);
                        }}
                        disabled={isCreating || sec > totalDurationSecs}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className={styles.timelineSection}>
              <div className={styles.timelineHeader}>
                <span className={styles.fieldLabel}>Segment Distribution</span>
                {plan && (
                  <span className={styles.planSummary}>
                    <strong>{plan.segmentCount}</strong>{" "}
                    {plan.segmentCount === 1 ? "segment" : "segments"} ·{" "}
                    <strong>{plan.totalDurationSecs.toFixed(1)}s</strong> total
                  </span>
                )}
              </div>

              {planError ? (
                <div className={styles.planWarning}>{planError}</div>
              ) : (
                plan && (
                  <>
                    <div
                      className={styles.timelineTrack}
                      aria-label="Preview segments timeline"
                    >
                      {plan.segments.map((seg) => {
                        const leftPct =
                          (seg.startSecs / plan.sourceDurationSecs) * 100;
                        const widthPct = Math.max(
                          (seg.durationSecs / plan.sourceDurationSecs) * 100,
                          0.8,
                        );
                        return (
                          <div
                            key={seg.index}
                            className={styles.timelineSegment}
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                            }}
                            title={`Segment #${seg.index + 1}: ${formatTimestamp(seg.startSecs)} – ${formatTimestamp(seg.startSecs + seg.durationSecs)} (${seg.durationSecs.toFixed(1)}s)`}
                          />
                        );
                      })}
                    </div>

                    <div className={styles.timelineBounds}>
                      <span>00:00</span>
                      <span>{formatDuration(plan.sourceDurationSecs)}</span>
                    </div>

                    <div className={styles.segmentPills}>
                      {plan.segments.map((seg) => (
                        <span key={seg.index} className={styles.segmentPill}>
                          <span className={styles.segmentIndex}>
                            #{seg.index + 1}
                          </span>
                          <span>
                            {formatTimestamp(seg.startSecs)}–
                            {formatTimestamp(seg.startSecs + seg.durationSecs)}
                          </span>
                        </span>
                      ))}
                    </div>
                  </>
                )
              )}
            </div>
          </div>
        </>
      )}

      {isCreating && progress && (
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
                Preview created ({result.segmentCount}{" "}
                {result.segmentCount === 1 ? "segment" : "segments"},{" "}
                {result.previewDurationSecs.toFixed(1)}s)
              </strong>{" "}
              in {(result.elapsedMs / 1000).toFixed(2)}s —{" "}
              {formatBytes(result.outputSizeBytes)}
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
            <span>Show in Folder</span>
          </button>
        </div>
      )}

      {video && (
        <BottomBar
          ariaLabel="Create preview"
          actions={
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void handleCreatePreview()}
              disabled={!canCreate}
            >
              {isCreating ? (
                <Loader2 size={15} className={styles.spin} />
              ) : (
                <Film size={15} />
              )}
              <span>
                {isCreating ? "Creating Preview..." : "Create Preview"}
              </span>
            </button>
          }
        >
          <div className={styles.optionsGroup}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Format</span>
              <select
                className={styles.input}
                value={outputFormat}
                onChange={(e) =>
                  setOutputFormat(e.target.value as PreviewFormat)
                }
                disabled={isCreating}
              >
                {OUTPUT_FORMATS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>Audio</span>
              <button
                type="button"
                className={`${styles.toggleBtn} ${hasAudio && includeAudio ? styles.toggleBtnActive : ""}`}
                onClick={() => setIncludeAudio((prev) => !prev)}
                disabled={isCreating || !hasAudio}
                aria-pressed={hasAudio && includeAudio}
              >
                {hasAudio && includeAudio ? (
                  <Volume2 size={14} />
                ) : (
                  <VolumeX size={14} />
                )}
                <span>
                  {!hasAudio
                    ? "No Audio Track"
                    : includeAudio
                      ? "Include Audio"
                      : "Muted"}
                </span>
              </button>
            </div>
          </div>
        </BottomBar>
      )}
    </section>
  );
}
