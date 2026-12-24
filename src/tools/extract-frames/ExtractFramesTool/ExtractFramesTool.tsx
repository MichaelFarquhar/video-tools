import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  CheckCircle2,
  Download,
  FolderOpen,
} from "lucide-react";
import { useTranslation } from "react-i18next";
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

          <Card>
            <div className={styles.formSection}>
              <Field label={t("tools.frames.gridLayout")}>
                <div className={styles.presetInputRow}>
                  <div className={styles.presetRow}>
                    {GRID_PRESETS.map((preset) => {
                      const active =
                        columns === preset.cols && rows === preset.rows;
                      return (
                        <Chip
                          key={preset.labelKey}
                          active={active}
                          accent="brand"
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
                        </Chip>
                      );
                    })}
                  </div>

                  <div className={styles.gridDims}>
                    <label className={styles.inlineNumber}>
                      <span className={`${styles.muted} ${styles.small}`}>
                        {t("tools.frames.cols")}
                      </span>
                      <Input
                        type="number"
                        accent="brand"
                        className={styles.tinyInput}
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
                      <Input
                        type="number"
                        accent="brand"
                        className={styles.tinyInput}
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
              </Field>

              <p className={`${styles.muted} ${styles.small}`}>
                {t("tools.frames.sheetSummary", {
                  tiles: totalTiles,
                  duration: formatDuration(video.durationSecs),
                  width: estimatedSheetWidth,
                })}
              </p>
            </div>
          </Card>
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
              onClick={() => void revealItemInDir(result.revealPath)}
            >
              <span>{t("common.showInFolder")}</span>
            </Button>
          }
        >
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
        </Alert>
      )}

      {video && (
        <BottomBar
          ariaLabel={t("tools.frames.bottomBarAria")}
          actions={
            <Button
              variant="primary"
              loading={isExtracting}
              icon={<Download size={15} />}
              onClick={() => void handleExport()}
              disabled={!canExport}
            >
              <span>
                {isExtracting
                  ? t("common.exporting")
                  : t("tools.frames.generateSheet")}
              </span>
            </Button>
          }
        >
          <div className={styles.optionsGroup}>
            <Field label={t("common.format")}>
              <Select
                accent="brand"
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
              </Select>
            </Field>

            <Field label={t("tools.frames.tileWidth")}>
              <Select
                accent="brand"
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
              </Select>
            </Field>
          </div>
        </BottomBar>
      )}
    </>
  );
}
