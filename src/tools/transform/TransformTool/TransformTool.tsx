import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  AlignCenter,
  Ban,
  CheckCircle2,
  Crop,
  FilePlus2,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useCancellableAsync } from "@hooks/useCancellableAsync";
import { useSingleVideo } from "@hooks/useSingleVideo";
import { useVideoJob } from "@hooks/useVideoJob";
import { ModuleHeaderActions } from "@views/ModuleView/ModuleView";
import { BottomBar } from "../../../components/layout/BottomBar/BottomBar";
import { ProgressBar } from "../../../components/ProgressBar/ProgressBar";
import { SaveModeToggle } from "../../../components/SaveModeToggle/SaveModeToggle";
import { VideoCard } from "../../../components/VideoCard/VideoCard";
import { VideoDropzone } from "../../../components/VideoDropzone/VideoDropzone";
import { VideoHeaderActions } from "../../../components/VideoHeaderActions/VideoHeaderActions";
import {
  type CropRect,
  type RotationAngle,
  type TransformAnalysis,
  type TransformVideoResult,
  VIDEO_EXTENSIONS,
  analyzeTransform,
  fileStem,
  formatBytes,
  previewTransformFrame,
  transformVideo,
} from "../../../lib/ffmpeg";
import { type SaveMode, resolveOutputDir } from "../../../lib/settings";
import { useAppDispatch, useAppSelector } from "../../../store/hooks";
import {
  type TransformTab,
  clearTransform,
  resetTransforms,
  setCropPreset,
  setCustomCrop,
  setFlipHorizontal,
  setFlipVertical,
  setTransformActiveTab,
  setTransformAnalysis,
  setTransformLossless,
  setTransformRotation,
  setTransformSaveMode,
  setTransformVideo,
} from "../../../store/slices/transformSlice";
import type { ToolProps } from "../../types";
import { CropOverlay } from "../CropOverlay/CropOverlay";
import {
  type CropPreset,
  clampCropRect,
  getOrientedDimensions,
  isFullFrameCrop,
} from "../cropMath";
import styles from "./TransformTool.module.css";

const ROTATION_OPTIONS = [
  {
    value: "none",
    labelKey: "tools.transformUi.rotateNone",
    hintKey: "tools.transformUi.rotateNoneHint",
  },
  {
    value: "ccw90",
    labelKey: "tools.transformUi.ccw90",
    hintKey: "tools.transformUi.ccw90Hint",
  },
  {
    value: "cw90",
    labelKey: "tools.transformUi.cw90",
    hintKey: "tools.transformUi.cw90Hint",
  },
  {
    value: "deg180",
    labelKey: "tools.transformUi.deg180",
    hintKey: "tools.transformUi.deg180Hint",
  },
] as const satisfies readonly {
  value: RotationAngle;
  labelKey: string;
  hintKey: string;
}[];

const CROP_PRESETS = [
  { value: "none", labelKey: "tools.transformUi.cropPresetNone" },
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
  { value: "4:3", label: "4:3" },
  { value: "1:1", label: "1:1" },
  { value: "4:5", label: "4:5" },
  { value: "21:9", label: "21:9" },
] as const satisfies readonly {
  value: Exclude<CropPreset, "auto" | "custom">;
  labelKey?: string;
  label?: string;
}[];

export function TransformTool({ ffmpegStatus, settings }: ToolProps) {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const idPrefix = useId();

  const {
    video: storedVideo,
    analysis: storedAnalysis,
    activeTab,
    rotation,
    flipHorizontal,
    flipVertical,
    crop,
    cropPreset,
    lossless: storedLossless,
    saveMode: storedSaveMode,
  } = useAppSelector((state) => state.transform);

  const lossless = storedLossless ?? settings.preferLosslessRotate;
  const saveMode: SaveMode = storedSaveMode ?? settings.defaultSaveMode;

  const job = useVideoJob<TransformVideoResult>({
    autoRevealOutput: settings.autoRevealOutput,
  });

  const {
    video,
    extra: analysis,
    isLoading,
    loadFromPaths: loadVideo,
    pickNewVideo: handleChangeVideo,
    refresh: refreshVideo,
    clear: handleClear,
  } = useSingleVideo<TransformAnalysis>({
    dialogTitle: t("tools.transformUi.dialogSelect"),
    video: storedVideo,
    extra: storedAnalysis,
    onVideoChange: (next) => dispatch(setTransformVideo(next)),
    onExtraChange: (next) => dispatch(setTransformAnalysis(next)),
    analyze: analyzeTransform,
    onBeforeLoad: job.reset,
    onLoaded: (_probed, nextAnalysis) => {
      dispatch(resetTransforms());
      if (nextAnalysis.hasBlackBars && settings.autoCropBlackBars) {
        dispatch(setCropPreset("auto"));
      }
      dispatch(
        setTransformLossless(
          settings.preferLosslessRotate && nextAnalysis.losslessSupported,
        ),
      );
    },
    onClear: () => {
      dispatch(clearTransform());
      job.reset();
    },
    onError: job.setError,
  });

  const oriented = analysis
    ? getOrientedDimensions(
        analysis.displayWidth,
        analysis.displayHeight,
        rotation,
      )
    : { width: 0, height: 0 };

  const effectiveCrop: CropRect | null =
    crop &&
    oriented.width > 0 &&
    oriented.height > 0 &&
    !isFullFrameCrop(crop, oriented.width, oriented.height)
      ? crop
      : null;

  const hasRotation = rotation !== "none";
  const hasFlip = flipHorizontal || flipVertical;
  const hasCrop = effectiveCrop !== null;
  const hasAnyTransform = hasRotation || hasFlip || hasCrop;

  // On the Crop tab, show the full oriented frame with the interactive CropOverlay.
  // On Rotate & Flip tabs, show the exact final cropped+oriented frame from FFmpeg.
  const previewCropArg = activeTab === "crop" ? null : effectiveCrop;

  const { data: previewUrl, isLoading: isPreviewLoading } =
    useCancellableAsync<string>(
      {
        enabled: Boolean(video && analysis && isTauri()),
        debounceMs: 80,
        keepPreviousOnError: true,
        fetcher: () =>
          previewTransformFrame({
            inputPath: video!.path,
            rotation,
            flipHorizontal,
            flipVertical,
            crop: previewCropArg,
          }),
      },
      [video, analysis, rotation, flipHorizontal, flipVertical, previewCropArg],
    );

  const outputWidth = effectiveCrop ? effectiveCrop.width : oriented.width;
  const outputHeight = effectiveCrop ? effectiveCrop.height : oriented.height;

  const canUseLossless =
    hasRotation &&
    !hasFlip &&
    !hasCrop &&
    (analysis?.losslessSupported ?? false);
  const effectiveLossless = lossless && canUseLossless;

  const handleTransform = async () => {
    if (!video || !analysis || !hasAnyTransform) return;
    job.reset();

    let outputPath: string | null = null;
    const overwrite = saveMode === "overwrite";

    if (!overwrite) {
      const baseDir = resolveOutputDir(settings, video.path);
      const stem = fileStem(video.path);
      const ext = video.extension || "mp4";
      const defaultPath = baseDir
        ? `${baseDir}/${stem}_transformed.${ext}`
        : `${stem}_transformed.${ext}`;

      outputPath = await save({
        title: t("tools.transformUi.dialogSave"),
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
        code: effectiveLossless
          ? "tools.transformUi.progressLossless"
          : "tools.transformUi.progressApplying",
      },
      task: (onProgress) =>
        transformVideo(
          {
            inputPath: video.path,
            outputPath,
            overwrite,
            rotation,
            flipHorizontal,
            flipVertical,
            crop: effectiveCrop,
            lossless: effectiveLossless,
          },
          onProgress,
        ),
      onSuccess: async (res) => {
        if (res.overwritten) {
          await refreshVideo(res.outputPath);
        }
      },
    });
  };

  const {
    isRunning: isProcessing,
    progress,
    progressText,
    error,
    result,
    setError,
    clearResult,
  } = job;

  const canApply =
    video !== null &&
    analysis !== null &&
    !isLoading &&
    !isProcessing &&
    ffmpegStatus?.available !== false &&
    hasAnyTransform;

  const currentCropValues: CropRect = crop ?? {
    x: 0,
    y: 0,
    width: oriented.width & ~1,
    height: oriented.height & ~1,
  };

  const updateCropField = (field: keyof CropRect, rawValue: string) => {
    const parsed = Number.parseInt(rawValue, 10);
    if (Number.isNaN(parsed) || oriented.width <= 0 || oriented.height <= 0) {
      return;
    }
    const next: CropRect = {
      ...currentCropValues,
      [field]: Math.max(0, parsed),
    };
    dispatch(setCustomCrop(clampCropRect(next, oriented.width, oriented.height)));
    clearResult();
  };

  const handleCenterCrop = () => {
    if (!effectiveCrop || oriented.width <= 0 || oriented.height <= 0) return;
    const x = Math.floor((oriented.width - effectiveCrop.width) / 2);
    const y = Math.floor((oriented.height - effectiveCrop.height) / 2);
    dispatch(setCustomCrop({ ...effectiveCrop, x, y }));
    clearResult();
  };

  const tabs: {
    id: TransformTab;
    label: string;
    active: boolean;
    hasEdit: boolean;
  }[] = [
    {
      id: "rotate",
      label: t("tools.transformUi.tabRotate"),
      active: activeTab === "rotate",
      hasEdit: hasRotation,
    },
    {
      id: "flip",
      label: t("tools.transformUi.tabFlip"),
      active: activeTab === "flip",
      hasEdit: hasFlip,
    },
    {
      id: "crop",
      label: t("tools.transformUi.tabCrop"),
      active: activeTab === "crop",
      hasEdit: hasCrop,
    },
  ];

  const rotationLabel =
    rotation === "cw90"
      ? t("tools.transformUi.cw90")
      : rotation === "ccw90"
        ? t("tools.transformUi.ccw90")
        : rotation === "deg180"
          ? t("tools.transformUi.deg180")
          : null;

  const resultTags: string[] = [];
  if (result) {
    if (result.rotated) resultTags.push(t("tools.transformUi.tagRotated"));
    if (result.flipped) resultTags.push(t("tools.transformUi.tagFlipped"));
    if (result.cropped) resultTags.push(t("tools.transformUi.tagCropped"));
    if (result.lossless) resultTags.push(t("tools.transformUi.tagLossless"));
  }

  return (
    <>
      {video && (
        <ModuleHeaderActions>
          {hasAnyTransform && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={() => {
                dispatch(resetTransforms());
                clearResult();
              }}
              disabled={isProcessing}
              title={t("tools.transformUi.resetTitle")}
            >
              <RotateCcw size={15} />
              <span>{t("common.reset")}</span>
            </button>
          )}
          <VideoHeaderActions
            onChangeVideo={() => void handleChangeVideo()}
            onClear={handleClear}
            disabled={isProcessing || isLoading}
          />
        </ModuleHeaderActions>
      )}

      {!video ? (
        <VideoDropzone
          multiple={false}
          disabled={isProcessing}
          isProbing={isLoading}
          dialogTitle={t("tools.transformUi.dialogSelect")}
          title={t("tools.transformUi.dropzoneTitle")}
          activeTitle={t("tools.transformUi.dropzoneActive")}
          onFilesSelected={loadVideo}
          onError={setError}
        />
      ) : (
        <>
          <VideoCard info={video} />

          <div className={styles.panelCard}>
            <div className={styles.previewBox}>
              {previewUrl ? (
                <div className={styles.previewStage}>
                  <img
                    src={previewUrl}
                    alt={t("tools.transformUi.previewAlt")}
                    className={styles.previewImg}
                    draggable={false}
                  />
                  {activeTab === "crop" &&
                    oriented.width > 0 &&
                    oriented.height > 0 && (
                      <CropOverlay
                        frameWidth={oriented.width}
                        frameHeight={oriented.height}
                        crop={crop}
                        disabled={isProcessing}
                        ariaLabel={t("tools.transformUi.cropOverlayAria")}
                        onChange={(next) => {
                          dispatch(setCustomCrop(next));
                          clearResult();
                        }}
                      />
                    )}
                </div>
              ) : (
                <div className={styles.previewEmpty}>
                  {isPreviewLoading ? (
                    <Loader2 size={22} className={styles.spin} />
                  ) : (
                    <ImageIcon size={24} />
                  )}
                  <span>
                    {isPreviewLoading
                      ? t("tools.transformUi.previewRendering")
                      : t("tools.transformUi.previewUnavailable")}
                  </span>
                </div>
              )}

              {isPreviewLoading && previewUrl && (
                <div className={styles.previewLoading}>
                  <Loader2 size={16} className={styles.spin} />
                </div>
              )}

              {outputWidth > 0 && outputHeight > 0 && (
                <div className={styles.previewBadge}>
                  {t("tools.transformUi.previewDims", {
                    w: outputWidth,
                    h: outputHeight,
                  })}
                </div>
              )}
            </div>

            {analysis && (
              <div className={styles.summaryBar}>
                <span className={styles.dimSummary}>
                  {analysis.displayWidth}×{analysis.displayHeight} →{" "}
                  <strong>
                    {outputWidth}×{outputHeight}
                  </strong>
                </span>

                <div className={styles.chipRow}>
                  {!hasAnyTransform ? (
                    <span className={styles.summaryHint}>
                      {t("tools.transformUi.summaryEmpty")}
                    </span>
                  ) : (
                    <>
                      {rotationLabel && (
                        <button
                          type="button"
                          className={styles.chip}
                          onClick={() => {
                            dispatch(setTransformRotation("none"));
                            clearResult();
                          }}
                          disabled={isProcessing}
                          title={t("tools.transformUi.removeTransform")}
                        >
                          <RotateCw size={12} />
                          <span>{rotationLabel}</span>
                          <X size={12} />
                        </button>
                      )}
                      {flipHorizontal && (
                        <button
                          type="button"
                          className={styles.chip}
                          onClick={() => {
                            dispatch(setFlipHorizontal(false));
                            clearResult();
                          }}
                          disabled={isProcessing}
                          title={t("tools.transformUi.removeTransform")}
                        >
                          <FlipHorizontal2 size={12} />
                          <span>{t("tools.transformUi.chipFlipH")}</span>
                          <X size={12} />
                        </button>
                      )}
                      {flipVertical && (
                        <button
                          type="button"
                          className={styles.chip}
                          onClick={() => {
                            dispatch(setFlipVertical(false));
                            clearResult();
                          }}
                          disabled={isProcessing}
                          title={t("tools.transformUi.removeTransform")}
                        >
                          <FlipVertical2 size={12} />
                          <span>{t("tools.transformUi.chipFlipV")}</span>
                          <X size={12} />
                        </button>
                      )}
                      {effectiveCrop && (
                        <button
                          type="button"
                          className={styles.chip}
                          onClick={() => {
                            dispatch(setCropPreset("none"));
                            clearResult();
                          }}
                          disabled={isProcessing}
                          title={t("tools.transformUi.removeTransform")}
                        >
                          <Crop size={12} />
                          <span>
                            {t("tools.transformUi.chipCrop", {
                              w: effectiveCrop.width,
                              h: effectiveCrop.height,
                            })}
                          </span>
                          <X size={12} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            <div
              className={styles.modeTabs}
              role="tablist"
              aria-label={t("tools.transformUi.tabsAria")}
            >
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={tab.active}
                  className={`${styles.modeTab} ${tab.active ? styles.modeTabActive : ""}`}
                  onClick={() => dispatch(setTransformActiveTab(tab.id))}
                  disabled={isProcessing}
                >
                  {tab.id === "rotate" ? (
                    <RotateCw size={15} />
                  ) : tab.id === "flip" ? (
                    <FlipHorizontal2 size={15} />
                  ) : (
                    <Crop size={15} />
                  )}
                  <span>{tab.label}</span>
                  {tab.hasEdit && (
                    <span className={styles.tabDot} aria-hidden="true" />
                  )}
                </button>
              ))}
            </div>

            {activeTab === "rotate" && (
              <div className={styles.tabPanel} role="tabpanel">
                <p className={styles.tabIntro}>
                  {t("tools.transformUi.rotateIntro")}
                </p>

                <div
                  className={styles.optionGrid}
                  role="radiogroup"
                  aria-label={t("tools.transformUi.rotationAria")}
                >
                  {ROTATION_OPTIONS.map((opt) => {
                    const active = rotation === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`${styles.optionCard} ${active ? styles.optionCardActive : ""}`}
                        onClick={() => {
                          dispatch(setTransformRotation(opt.value));
                          clearResult();
                        }}
                        disabled={isProcessing}
                      >
                        <span className={styles.optionIcon}>
                          {opt.value === "none" ? (
                            <Ban size={16} />
                          ) : opt.value === "ccw90" ? (
                            <RotateCcw size={16} />
                          ) : opt.value === "cw90" ? (
                            <RotateCw size={16} />
                          ) : (
                            <RefreshCw size={16} />
                          )}
                        </span>
                        <span className={styles.optionCopy}>
                          <span className={styles.optionTitle}>
                            {t(opt.labelKey)}
                          </span>
                          <span className={styles.optionHint}>
                            {t(opt.hintKey)}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {analysis && hasRotation && (
                  <div className={styles.infoCard}>
                    <div className={styles.infoCopy}>
                      <span className={styles.infoTitle}>
                        {canUseLossless
                          ? t("tools.transformUi.methodTitle")
                          : t("tools.transformUi.reencodeRequiredTitle")}
                      </span>
                      <p className={styles.infoDesc}>
                        {canUseLossless
                          ? t("tools.transformUi.methodHint")
                          : t("tools.transformUi.reencodeRequiredHint")}
                      </p>
                    </div>

                    {canUseLossless && (
                      <div
                        className={styles.segmented}
                        role="radiogroup"
                        aria-label={t("tools.transformUi.methodAria")}
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={lossless}
                          className={`${styles.segmentedBtn} ${lossless ? styles.segmentedBtnActive : ""}`}
                          onClick={() => dispatch(setTransformLossless(true))}
                          disabled={isProcessing}
                        >
                          {t("tools.transformUi.methodLossless")}
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={!lossless}
                          className={`${styles.segmentedBtn} ${!lossless ? styles.segmentedBtnActive : ""}`}
                          onClick={() => dispatch(setTransformLossless(false))}
                          disabled={isProcessing}
                        >
                          {t("tools.transformUi.methodReencode")}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === "flip" && (
              <div className={styles.tabPanel} role="tabpanel">
                <p className={styles.tabIntro}>
                  {t("tools.transformUi.flipIntro")}
                </p>

                <div className={styles.flipGrid}>
                  <button
                    type="button"
                    aria-pressed={flipHorizontal}
                    className={`${styles.optionCard} ${flipHorizontal ? styles.optionCardActive : ""}`}
                    onClick={() => {
                      dispatch(setFlipHorizontal(!flipHorizontal));
                      clearResult();
                    }}
                    disabled={isProcessing}
                  >
                    <span className={styles.optionIcon}>
                      <FlipHorizontal2 size={18} />
                    </span>
                    <span className={styles.optionCopy}>
                      <span className={styles.optionTitle}>
                        {t("tools.transformUi.flipHorizontal")}
                      </span>
                      <span className={styles.optionHint}>
                        {t("tools.transformUi.flipHorizontalHint")}
                      </span>
                    </span>
                    <span
                      className={`${styles.stateBadge} ${flipHorizontal ? styles.stateBadgeActive : ""}`}
                    >
                      {flipHorizontal
                        ? t("tools.transformUi.stateOn")
                        : t("tools.transformUi.stateOff")}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={flipVertical}
                    className={`${styles.optionCard} ${flipVertical ? styles.optionCardActive : ""}`}
                    onClick={() => {
                      dispatch(setFlipVertical(!flipVertical));
                      clearResult();
                    }}
                    disabled={isProcessing}
                  >
                    <span className={styles.optionIcon}>
                      <FlipVertical2 size={18} />
                    </span>
                    <span className={styles.optionCopy}>
                      <span className={styles.optionTitle}>
                        {t("tools.transformUi.flipVertical")}
                      </span>
                      <span className={styles.optionHint}>
                        {t("tools.transformUi.flipVerticalHint")}
                      </span>
                    </span>
                    <span
                      className={`${styles.stateBadge} ${flipVertical ? styles.stateBadgeActive : ""}`}
                    >
                      {flipVertical
                        ? t("tools.transformUi.stateOn")
                        : t("tools.transformUi.stateOff")}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === "crop" && (
              <div className={styles.tabPanel} role="tabpanel">
                <p className={styles.tabIntro}>
                  {t("tools.transformUi.cropIntro")}
                </p>

                {analysis?.hasBlackBars && analysis.detectedCrop && (
                  <div className={styles.infoCard}>
                    <div className={styles.infoCopy}>
                      <div className={styles.infoTitleRow}>
                        <span className={styles.pillHighlight}>
                          <Sparkles size={11} />
                          <span>{t("tools.transformUi.cropDetected")}</span>
                        </span>
                      </div>
                      <p className={styles.infoDesc}>
                        {t("tools.transformUi.cropDescription", {
                          w: analysis.detectedCrop.width,
                          h: analysis.detectedCrop.height,
                        })}
                      </p>
                    </div>

                    <button
                      type="button"
                      className={`${styles.toggleBtn} ${cropPreset === "auto" ? styles.toggleBtnActive : ""}`}
                      onClick={() => {
                        dispatch(
                          setCropPreset(cropPreset === "auto" ? "none" : "auto"),
                        );
                        clearResult();
                      }}
                      disabled={isProcessing}
                      aria-pressed={cropPreset === "auto"}
                    >
                      <Crop size={14} />
                      <span>
                        {cropPreset === "auto"
                          ? t("tools.transformUi.cropRemoving")
                          : t("tools.transformUi.cropApplyAuto")}
                      </span>
                    </button>
                  </div>
                )}

                <div className={styles.field}>
                  <span className={styles.fieldLabel}>
                    {t("tools.transformUi.cropPresetsLabel")}
                  </span>
                  <div
                    className={styles.presetRow}
                    role="radiogroup"
                    aria-label={t("tools.transformUi.cropPresetsAria")}
                  >
                    {CROP_PRESETS.map((preset) => {
                      const active = cropPreset === preset.value;
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`${styles.presetBtn} ${active ? styles.presetBtnActive : ""}`}
                          onClick={() => {
                            dispatch(setCropPreset(preset.value));
                            clearResult();
                          }}
                          disabled={isProcessing}
                        >
                          {"labelKey" in preset
                            ? t(preset.labelKey)
                            : preset.label}
                        </button>
                      );
                    })}
                    {cropPreset === "custom" && (
                      <span className={styles.presetCustomPill}>
                        {t("tools.transformUi.cropPresetCustom")}
                      </span>
                    )}
                  </div>
                </div>

                <div className={styles.cropInputsRow}>
                  <div className={styles.cropInputGroup}>
                    <label
                      htmlFor={`${idPrefix}-w`}
                      className={styles.cropInputLabel}
                    >
                      {t("tools.transformUi.cropWidth")}
                    </label>
                    <input
                      id={`${idPrefix}-w`}
                      type="number"
                      min={16}
                      max={oriented.width || undefined}
                      step={2}
                      className={styles.numInput}
                      value={currentCropValues.width}
                      onChange={(e) => updateCropField("width", e.target.value)}
                      disabled={isProcessing}
                    />
                  </div>
                  <div className={styles.cropInputGroup}>
                    <label
                      htmlFor={`${idPrefix}-h`}
                      className={styles.cropInputLabel}
                    >
                      {t("tools.transformUi.cropHeight")}
                    </label>
                    <input
                      id={`${idPrefix}-h`}
                      type="number"
                      min={16}
                      max={oriented.height || undefined}
                      step={2}
                      className={styles.numInput}
                      value={currentCropValues.height}
                      onChange={(e) => updateCropField("height", e.target.value)}
                      disabled={isProcessing}
                    />
                  </div>
                  <div className={styles.cropInputGroup}>
                    <label
                      htmlFor={`${idPrefix}-x`}
                      className={styles.cropInputLabel}
                    >
                      {t("tools.transformUi.cropX")}
                    </label>
                    <input
                      id={`${idPrefix}-x`}
                      type="number"
                      min={0}
                      max={Math.max(0, oriented.width - currentCropValues.width)}
                      step={2}
                      className={styles.numInput}
                      value={currentCropValues.x}
                      onChange={(e) => updateCropField("x", e.target.value)}
                      disabled={isProcessing}
                    />
                  </div>
                  <div className={styles.cropInputGroup}>
                    <label
                      htmlFor={`${idPrefix}-y`}
                      className={styles.cropInputLabel}
                    >
                      {t("tools.transformUi.cropY")}
                    </label>
                    <input
                      id={`${idPrefix}-y`}
                      type="number"
                      min={0}
                      max={Math.max(
                        0,
                        oriented.height - currentCropValues.height,
                      )}
                      step={2}
                      className={styles.numInput}
                      value={currentCropValues.y}
                      onChange={(e) => updateCropField("y", e.target.value)}
                      disabled={isProcessing}
                    />
                  </div>

                  <div className={styles.cropActions}>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnSecondary}`}
                      onClick={handleCenterCrop}
                      disabled={isProcessing || !hasCrop}
                    >
                      <AlignCenter size={14} />
                      <span>{t("tools.transformUi.cropCenter")}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {isProcessing && progress && progressText && (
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
                  ? t("tools.transformUi.resultOverwritten")
                  : t("tools.transformUi.resultSaved")}
              </strong>{" "}
              ({result.outputWidth}×{result.outputHeight}
              {resultTags.length > 0 ? `, ${resultTags.join(", ")}` : ""}){" "}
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

      {video && analysis && (
        <BottomBar
          ariaLabel={t("tools.transformUi.bottomBarAria")}
          actions={
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void handleTransform()}
              disabled={!canApply}
            >
              {isProcessing ? (
                <Loader2 size={15} className={styles.spin} />
              ) : saveMode === "overwrite" ? (
                <Save size={15} />
              ) : (
                <FilePlus2 size={15} />
              )}
              <span>
                {isProcessing
                  ? t("tools.transformUi.transforming")
                  : saveMode === "overwrite"
                    ? t("common.overwriteOriginal")
                    : t("common.saveAsNewFile")}
              </span>
            </button>
          }
        >
          <SaveModeToggle
            value={saveMode}
            onChange={(next) => dispatch(setTransformSaveMode(next))}
            disabled={isProcessing}
          />

          <span className={styles.bottomMeta}>
            {hasAnyTransform
              ? `${outputWidth}×${outputHeight} ${
                  effectiveLossless
                    ? t("tools.transformUi.metaLossless")
                    : t("tools.transformUi.metaReencode")
                }`
              : t("tools.transformUi.metaSelectTransform")}
          </span>
        </BottomBar>
      )}
    </>
  );
}
