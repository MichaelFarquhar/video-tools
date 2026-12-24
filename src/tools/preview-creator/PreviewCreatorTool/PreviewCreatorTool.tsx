import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  CheckCircle2,
  Film,
  FolderOpen,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCancellableAsync } from "@hooks/useCancellableAsync";
import { useSingleVideo } from "@hooks/useSingleVideo";
import { useVideoJob } from "@hooks/useVideoJob";
import { Alert } from "@ui/Alert/Alert";
import { Button } from "@ui/Button/Button";
import { Card } from "@ui/Card/Card";
import { Chip } from "@ui/Chip/Chip";
import { Field } from "@ui/Field/Field";
import { Input } from "@ui/Input/Input";
import { Select } from "@ui/Select/Select";
import { ModuleHeaderActions } from "@views/ModuleView/ModuleView";
import { BottomBar } from "../../../components/layout/BottomBar/BottomBar";
import { ProgressBar } from "../../../components/ProgressBar/ProgressBar";
import { VideoCard } from "../../../components/VideoCard/VideoCard";
import { VideoDropzone } from "../../../components/VideoDropzone/VideoDropzone";
import { VideoHeaderActions } from "../../../components/VideoHeaderActions/VideoHeaderActions";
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
import { useAppDispatch, useAppSelector } from "../../../store/hooks";
import {
  clearPreviewCreator,
  setPreviewCreatorVideo,
  setPreviewIncludeAudio,
  setPreviewOutputFormat,
  setPreviewSegmentDurationSecs,
  setPreviewTotalDurationSecs,
  togglePreviewIncludeAudio,
} from "../../../store/slices/previewCreatorSlice";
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
  const dispatch = useAppDispatch();
  const {
    video: storedVideo,
    totalDurationSecs,
    segmentDurationSecs,
    outputFormat: storedOutputFormat,
    includeAudio,
  } = useAppSelector((state) => state.previewCreator);

  const outputFormat: PreviewFormat =
    storedOutputFormat ?? settings.defaultPreviewFormat;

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
    video: storedVideo,
    onVideoChange: (next) => dispatch(setPreviewCreatorVideo(next)),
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
        dispatch(setPreviewTotalDurationSecs(defaultTotal));
        dispatch(setPreviewSegmentDurationSecs(defaultSeg));
      }
      dispatch(setPreviewIncludeAudio(probed.audioCodec !== null));
    },
    onClear: () => {
      dispatch(clearPreviewCreator());
      job.reset();
    },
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
    <>
      {video && (
        <ModuleHeaderActions>
          <VideoHeaderActions
            onChangeVideo={() => void handleChangeVideo()}
            onClear={handleClear}
            disabled={isCreating}
          />
        </ModuleHeaderActions>
      )}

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

          <Card>
            <div className={styles.controlsGrid}>
              <Field
                label={t("tools.preview.previewLength")}
                htmlFor="preview-total-secs"
              >
                <div className={styles.presetInputRow}>
                  <Input
                    id="preview-total-secs"
                    type="number"
                    className={styles.compactInput}
                    min={1}
                    max={
                      sourceDuration > 0 ? Math.floor(sourceDuration) : undefined
                    }
                    step={1}
                    value={totalDurationSecs}
                    onChange={(e) => {
                      const v = e.currentTarget.valueAsNumber;
                      if (Number.isFinite(v) && v > 0) {
                        dispatch(setPreviewTotalDurationSecs(v));
                        clearResult();
                      }
                    }}
                    disabled={isCreating}
                  />
                  <div className={styles.presetRow}>
                    {PREVIEW_LENGTH_PRESETS.map((sec) => (
                      <Chip
                        key={sec}
                        active={totalDurationSecs === sec}
                        onClick={() => {
                          dispatch(setPreviewTotalDurationSecs(sec));
                          clearResult();
                        }}
                        disabled={
                          isCreating ||
                          (sourceDuration > 0 && sec > sourceDuration)
                        }
                      >
                        {t("tools.preview.secondsPreset", { n: sec })}
                      </Chip>
                    ))}
                  </div>
                </div>
              </Field>

              <Field
                label={t("tools.preview.segmentLength")}
                htmlFor="preview-segment-secs"
              >
                <div className={styles.presetInputRow}>
                  <Input
                    id="preview-segment-secs"
                    type="number"
                    className={styles.compactInput}
                    min={0.5}
                    max={totalDurationSecs}
                    step={0.5}
                    value={segmentDurationSecs}
                    onChange={(e) => {
                      const v = e.currentTarget.valueAsNumber;
                      if (Number.isFinite(v) && v > 0) {
                        dispatch(setPreviewSegmentDurationSecs(v));
                        clearResult();
                      }
                    }}
                    disabled={isCreating}
                  />
                  <div className={styles.presetRow}>
                    {SEGMENT_LENGTH_PRESETS.map((sec) => (
                      <Chip
                        key={sec}
                        active={segmentDurationSecs === sec}
                        onClick={() => {
                          dispatch(setPreviewSegmentDurationSecs(sec));
                          clearResult();
                        }}
                        disabled={isCreating || sec > totalDurationSecs}
                      >
                        {t("tools.preview.secondsPreset", { n: sec })}
                      </Chip>
                    ))}
                  </div>
                </div>
              </Field>
            </div>

            <Card variant="recessed" padding="sm" className={styles.timelineSection}>
              <div className={styles.timelineHeader}>
                <span className={styles.timelineLabel}>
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
                <Alert variant="warning">{planError}</Alert>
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
            </Card>
          </Card>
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
        </Alert>
      )}

      {video && (
        <BottomBar
          ariaLabel={t("tools.preview.bottomBarAria")}
          actions={
            <Button
              variant="primary"
              loading={isCreating}
              icon={<Film size={15} />}
              onClick={() => void handleCreatePreview()}
              disabled={!canCreate}
            >
              <span>
                {isCreating
                  ? t("tools.preview.creating")
                  : t("tools.preview.create")}
              </span>
            </Button>
          }
        >
          <div className={styles.optionsGroup}>
            <Field label={t("common.format")}>
              <Select
                value={outputFormat}
                onChange={(e) =>
                  dispatch(
                    setPreviewOutputFormat(e.target.value as PreviewFormat),
                  )
                }
                disabled={isCreating}
              >
                {OUTPUT_FORMATS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label={t("tools.preview.audio")}>
              <Chip
                active={hasAudio && includeAudio}
                onClick={() => dispatch(togglePreviewIncludeAudio())}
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
              </Chip>
            </Field>
          </div>
        </BottomBar>
      )}
    </>
  );
}
