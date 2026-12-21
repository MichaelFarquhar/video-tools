import { useState } from "react";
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
import { useCancellableAsync } from "@hooks/useCancellableAsync";
import { useSingleVideo } from "@hooks/useSingleVideo";
import { useVideoJob } from "@hooks/useVideoJob";
import { FfmpegBanner } from "../../../components/FfmpegBanner/FfmpegBanner";
import { BottomBar } from "../../../components/layout/BottomBar/BottomBar";
import { ProgressBar } from "../../../components/ProgressBar/ProgressBar";
import { VideoCard } from "../../../components/VideoCard/VideoCard";
import { VideoDropzone } from "../../../components/VideoDropzone/VideoDropzone";
import { translateBackendError } from "../../../i18n/messages";
import {
  type CreatePreviewResult,
  type PreviewPlan,
  createPreview,
  fileStem,
  formatBytes,
  formatDuration,
  formatTimestamp,
  planPreview,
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
  const [totalDurationSecs, setTotalDurationSecs] = useState<number>(15);
  const [segmentDurationSecs, setSegmentDurationSecs] = useState<number>(3);
  const [outputFormat, setOutputFormat] = useState<PreviewFormat>(
    settings.defaultPreviewFormat,
  );
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);

  const job = useVideoJob<CreatePreviewResult>({
    autoRevealOutput: settings.autoRevealOutput,
  });

  const {
    video,
    isLoading: isProbing,
    loadFromPaths: loadVideo,
    pickNewVideo: handleChangeVideo,
    clear: handleClear,
  } = useSingleVideo({
    dialogTitle: t("tools.preview.dialogSelect"),
    onBeforeLoad: job.reset,
    onLoaded: (probed) => {
      if (!probed) return;
      const dur = probed.durationSecs;
      if (dur && dur > 0) {
        const defaultTotal = dur >= 15 ? 15 : Math.max(1, Math.floor(dur));
        const defaultSeg =
          defaultTotal >= 3
            ? 3
            : Math.max(0.5, Number((defaultTotal / 3).toFixed(1)));
        setTotalDurationSecs(defaultTotal);
        setSegmentDurationSecs(defaultSeg);
      }
      setIncludeAudio(probed.audioCodec !== null);
    },
    onClear: job.reset,
    onError: job.setError,
  });

  const sourceDuration = video?.durationSecs ?? 0;
  const hasValidDuration = Boolean(video && sourceDuration > 0);

  // Recompute preview segment plan in Rust whenever video or durations change
  const { data: plan, error: rawPlanError } = useCancellableAsync<PreviewPlan>(
    {
      enabled: hasValidDuration,
      fetcher: () =>
        planPreview(sourceDuration, totalDurationSecs, segmentDurationSecs),
    },
    [video, sourceDuration, totalDurationSecs, segmentDurationSecs],
  );

  const planError = !video
    ? null
    : !hasValidDuration
      ? t("tools.preview.noDuration")
      : rawPlanError
        ? translateBackendError(t, rawPlanError)
        : null;

  const handleCreatePreview = async () => {
    if (!video || !plan) return;
    job.reset();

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

    await job.run({
      initialProgress: { percent: 0, code: "tools.preview.progressStarting" },
      task: (onProgress) =>
        createPreview(
          {
            inputPath: video.path,
            outputPath,
            totalDurationSecs,
            segmentDurationSecs,
            includeAudio: hasAudio && includeAudio,
          },
          onProgress,
        ),
    });
  };

  const {
    isRunning: isCreating,
    progress,
    progressText,
    error,
    result,
    setError,
    clearResult,
  } = job;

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
                        clearResult();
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
                          clearResult();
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
                        clearResult();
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
                          clearResult();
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
