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

const OUTPUT_FORMATS = [
  { value: "mp4", labelKey: "tools.preview.formatMp4" },
  { value: "mkv", labelKey: "tools.preview.formatMkv" },
  { value: "webm", labelKey: "tools.preview.formatWebm" },
] as const satisfies readonly { value: PreviewFormat; labelKey: string }[];

export function PreviewCreatorTool({ ffmpegStatus, settings }: ToolProps) {
  const { t, i18n } = useTranslation();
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
      setError(translateBackendError(t, err));
    } finally {
      setIsProbing(false);
    }
  }, [t]);

  // Recompute preview segment plan in Rust whenever video or durations change
  useEffect(() => {
    const dur = video?.durationSecs;
    if (!video || !dur || dur <= 0) {
      setPlan(null);
      setPlanError(video ? t("tools.preview.noDuration") : null);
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
          setPlanError(translateBackendError(t, err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [video, totalDurationSecs, segmentDurationSecs, t]);

  const handleChangeVideo = async () => {
    if (!isTauri()) {
      setError(t("errors.tauriRequired"));
      return;
    }
    const paths = await pickVideoFiles({
      multiple: false,
      title: t("tools.preview.dialogSelect"),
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
      title: t("tools.preview.dialogSave"),
      defaultPath,
      filters: [
        {
          name: t("common.dialogFilter.extVideo", {
            ext: outputFormat.toUpperCase(),
          }),
          extensions: [outputFormat],
        },
      ],
    });
    if (!outputPath) return;

    setIsCreating(true);
    setProgress({ percent: 0, code: "tools.preview.progressStarting" });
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
      setError(translateBackendError(t, err));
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

  const progressText = progress ? translateProgress(t, progress) : null;

  return (
    <section className={styles.toolView}>
      <header className={styles.toolHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <Film size={14} strokeWidth={2} />
            </span>
            <h1>{t("tools.preview.title")}</h1>
          </div>
          <p className={styles.muted}>{t("tools.preview.subtitle")}</p>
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
              <span>{t("common.changeVideo")}</span>
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={handleClear}
              disabled={isCreating}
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
          disabled={isCreating}
          isProbing={isProbing}
          dialogTitle={t("tools.preview.dialogSelect")}
          title={t("tools.preview.dropzoneTitle")}
          activeTitle={t("tools.preview.dropzoneActive")}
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
                  {t("tools.preview.previewLength")}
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
                        {t("tools.preview.secondsPreset", { n: sec })}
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
                  {t("tools.preview.segmentLength")}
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
                        {t("tools.preview.secondsPreset", { n: sec })}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className={styles.timelineSection}>
              <div className={styles.timelineHeader}>
                <span className={styles.fieldLabel}>
                  {t("tools.preview.timelineLabel")}
                </span>
                {plan && (
                  <span className={styles.planSummary}>
                    {t("tools.preview.timelineSummary", {
                      count: plan.segmentCount,
                      secs: plan.totalDurationSecs.toFixed(1),
                    })}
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
                      aria-label={t("tools.preview.timelineAria")}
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
                            title={t("tools.preview.segmentTitle", {
                              n: seg.index + 1,
                              start: formatTimestamp(seg.startSecs),
                              end: formatTimestamp(
                                seg.startSecs + seg.durationSecs,
                              ),
                              secs: seg.durationSecs.toFixed(1),
                            })}
                          />
                        );
                      })}
                    </div>

                    <div className={styles.timelineBounds}>
                      <span>{t("tools.preview.timelineStart")}</span>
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

      {isCreating && progress && progressText && (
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
                {t("tools.preview.success", {
                  count: result.segmentCount,
                  secs: result.previewDurationSecs.toFixed(1),
                })}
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
          ariaLabel={t("tools.preview.bottomBarAria")}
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
                {isCreating
                  ? t("tools.preview.creating")
                  : t("tools.preview.create")}
              </span>
            </button>
          }
        >
          <div className={styles.optionsGroup}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t("common.format")}</span>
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
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </label>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>
                {t("tools.preview.audio")}
              </span>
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
                    ? t("tools.preview.audioNone")
                    : includeAudio
                      ? t("tools.preview.audioInclude")
                      : t("tools.preview.audioMuted")}
                </span>
              </button>
            </div>
          </div>
        </BottomBar>
      )}
    </section>
  );
}
