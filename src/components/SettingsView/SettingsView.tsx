import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cpu,
  FolderOpen,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Settings,
  Sliders,
  Terminal,
  X,
} from "lucide-react";
import type { FfmpegStatus, ImageFormat } from "../../lib/ffmpeg";
import {
  type AppSettings,
  type AudioBitrateKbps,
  DEFAULT_SETTINGS,
  type EncodingPreset,
  type PreviewFormat,
  type SaveMode,
} from "../../lib/settings";
import styles from "./SettingsView.module.css";

interface SettingsViewProps {
  settings: AppSettings;
  ffmpegStatus: FfmpegStatus | null;
  inTauri: boolean;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onResetSettings: () => Promise<void>;
  onRetryFfmpeg: () => void;
}

const PRESET_OPTIONS: { value: EncodingPreset; label: string; hint: string }[] =
  [
    { value: "ultrafast", label: "Ultrafast", hint: "Fastest, largest files" },
    { value: "veryfast", label: "Very Fast", hint: "Quick exports" },
    { value: "fast", label: "Fast (Default)", hint: "Balanced speed & size" },
    { value: "medium", label: "Medium", hint: "Better compression" },
    { value: "slow", label: "Slow", hint: "Smallest files, slower" },
  ];

const AUDIO_BITRATES: AudioBitrateKbps[] = [128, 192, 256, 320];

const IMAGE_FORMAT_OPTIONS: { value: ImageFormat; label: string }[] = [
  { value: "png", label: "PNG (Lossless)" },
  { value: "jpg", label: "JPG (Compact)" },
  { value: "webp", label: "WebP (Modern)" },
];

const PREVIEW_FORMAT_OPTIONS: { value: PreviewFormat; label: string }[] = [
  { value: "mp4", label: "MP4 (H.264 / Universal)" },
  { value: "mkv", label: "MKV (H.264)" },
  { value: "webm", label: "WebM (VP9)" },
];

function describeCrf(crf: number): string {
  if (crf <= 16) return "Near-Lossless";
  if (crf <= 19) return "High Quality";
  if (crf <= 23) return "Balanced";
  return "Compact";
}

function isDefaultSettings(current: AppSettings): boolean {
  return (
    current.ffmpegPath === DEFAULT_SETTINGS.ffmpegPath &&
    current.ffprobePath === DEFAULT_SETTINGS.ffprobePath &&
    current.defaultOutputDir === DEFAULT_SETTINGS.defaultOutputDir &&
    current.defaultSaveMode === DEFAULT_SETTINGS.defaultSaveMode &&
    current.autoRevealOutput === DEFAULT_SETTINGS.autoRevealOutput &&
    current.encodingPreset === DEFAULT_SETTINGS.encodingPreset &&
    current.videoCrf === DEFAULT_SETTINGS.videoCrf &&
    current.audioBitrateKbps === DEFAULT_SETTINGS.audioBitrateKbps &&
    current.defaultImageFormat === DEFAULT_SETTINGS.defaultImageFormat &&
    current.imageQuality === DEFAULT_SETTINGS.imageQuality &&
    current.defaultPreviewFormat === DEFAULT_SETTINGS.defaultPreviewFormat &&
    current.preferLosslessRotate === DEFAULT_SETTINGS.preferLosslessRotate &&
    current.autoCropBlackBars === DEFAULT_SETTINGS.autoCropBlackBars
  );
}

export function SettingsView({
  settings,
  ffmpegStatus,
  inTauri,
  onUpdateSettings,
  onResetSettings,
  onRetryFfmpeg,
}: SettingsViewProps) {
  const [ffmpegDraft, setFfmpegDraft] = useState(settings.ffmpegPath);
  const [ffprobeDraft, setFfprobeDraft] = useState(settings.ffprobePath);
  const [outputDirDraft, setOutputDirDraft] = useState(
    settings.defaultOutputDir,
  );
  const [crfDraft, setCrfDraft] = useState(settings.videoCrf);
  const [imageQualityDraft, setImageQualityDraft] = useState(
    settings.imageQuality,
  );
  const [savedIndicator, setSavedIndicator] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  const savedTimerRef = useRef<number | null>(null);
  const sliderTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setFfmpegDraft(settings.ffmpegPath);
    setFfprobeDraft(settings.ffprobePath);
    setOutputDirDraft(settings.defaultOutputDir);
    setCrfDraft(settings.videoCrf);
    setImageQualityDraft(settings.imageQuality);
  }, [settings]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
      if (sliderTimerRef.current !== null) {
        window.clearTimeout(sliderTimerRef.current);
      }
    };
  }, []);

  const flashSaved = () => {
    setSavedIndicator(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      setSavedIndicator(false);
    }, 1800);
  };

  const commitPatch = async (patch: Partial<AppSettings>) => {
    setError(null);
    const next: AppSettings = { ...settings, ...patch };
    try {
      await onUpdateSettings(next);
      flashSaved();
    } catch (err) {
      setError(String(err));
    }
  };

  const scheduleSliderCommit = (patch: Partial<AppSettings>) => {
    if (sliderTimerRef.current !== null) {
      window.clearTimeout(sliderTimerRef.current);
    }
    sliderTimerRef.current = window.setTimeout(() => {
      void commitPatch(patch);
    }, 180);
  };

  const handleBrowseBinary = async (field: "ffmpegPath" | "ffprobePath") => {
    if (!inTauri) {
      setError("Run via `pnpm tauri dev` to browse local executables.");
      return;
    }
    const label = field === "ffmpegPath" ? "FFmpeg" : "FFprobe";
    const selected = await open({
      title: `Select ${label} executable`,
      multiple: false,
      directory: false,
    });
    if (typeof selected === "string" && selected) {
      if (field === "ffmpegPath") setFfmpegDraft(selected);
      else setFfprobeDraft(selected);
      await commitPatch({ [field]: selected });
    }
  };

  const handleBrowseOutputDir = async () => {
    if (!inTauri) {
      setError("Run via `pnpm tauri dev` to browse local folders.");
      return;
    }
    const selected = await open({
      title: "Select default output folder",
      multiple: false,
      directory: true,
      defaultPath: outputDirDraft || undefined,
    });
    if (typeof selected === "string" && selected) {
      setOutputDirDraft(selected);
      await commitPatch({ defaultOutputDir: selected });
    }
  };

  const handleReset = async () => {
    setError(null);
    setIsResetting(true);
    try {
      await onResetSettings();
      flashSaved();
    } catch (err) {
      setError(String(err));
    } finally {
      setIsResetting(false);
    }
  };

  const atDefaults = isDefaultSettings(settings);

  return (
    <section className={styles.view}>
      <header className={styles.header}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <Settings size={14} strokeWidth={2} />
            </span>
            <h1>Settings</h1>
          </div>
          <p className={styles.muted}>
            Configure FFmpeg binaries, export behavior, encoding quality, and
            tool defaults.
          </p>
        </div>

        <div className={styles.headerActions}>
          {savedIndicator && (
            <span className={styles.savedPill} role="status">
              <Check size={13} />
              <span>Saved</span>
            </span>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnGhost}`}
            onClick={() => void handleReset()}
            disabled={atDefaults || isResetting}
            title="Restore all settings to default values"
          >
            <RotateCcw size={14} />
            <span>Reset Defaults</span>
          </button>
        </div>
      </header>

      {error && (
        <div className={styles.errorBanner} role="alert">
          <AlertTriangle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* Section 1: FFmpeg Engine */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <Terminal size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>FFmpeg Engine</h2>
              <p className={styles.sectionDesc}>
                Override system PATH detection if FFmpeg or FFprobe live in a
                custom folder.
              </p>
            </div>
          </div>
        </div>

        <div
          className={`${styles.statusBox} ${
            !inTauri || ffmpegStatus === null
              ? styles.statusBoxNeutral
              : ffmpegStatus.available
                ? styles.statusBoxOk
                : styles.statusBoxWarn
          }`}
        >
          <div className={styles.statusCopy}>
            {ffmpegStatus?.available ? (
              <CheckCircle2 size={16} className={styles.statusIconOk} />
            ) : (
              <AlertTriangle size={16} className={styles.statusIconWarn} />
            )}
            <div className={styles.statusTextBlock}>
              <div className={styles.statusHeading}>
                {!inTauri
                  ? "Browser Preview Mode"
                  : ffmpegStatus === null
                    ? "Checking FFmpeg..."
                    : ffmpegStatus.available
                      ? "FFmpeg Ready"
                      : "FFmpeg Not Detected"}
                {inTauri && ffmpegStatus && (
                  <span className={styles.statusMeta}>
                    {ffmpegStatus.ffprobeAvailable
                      ? "· ffprobe available"
                      : "· ffprobe missing"}
                  </span>
                )}
              </div>
              {ffmpegStatus?.ffmpegVersion && (
                <div className={styles.versionLine}>
                  {ffmpegStatus.ffmpegVersion}
                </div>
              )}
            </div>
          </div>

          {inTauri && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={onRetryFfmpeg}
            >
              <RefreshCw size={13} />
              <span>Re-check</span>
            </button>
          )}
        </div>

        <div className={styles.settingList}>
          <div className={styles.settingRowStacked}>
            <div className={styles.settingCopy}>
              <label htmlFor="ffmpeg-path" className={styles.settingLabel}>
                FFmpeg Executable Path
              </label>
              <span className={styles.settingHint}>
                Leave empty to use <code>ffmpeg</code> from your system PATH.
              </span>
            </div>
            <div className={styles.pathControl}>
              <input
                id="ffmpeg-path"
                type="text"
                className={`${styles.input} ${styles.monoInput}`}
                value={ffmpegDraft}
                placeholder="Auto-detect from PATH"
                onChange={(e) => setFfmpegDraft(e.target.value)}
                onBlur={() => {
                  if (ffmpegDraft.trim() !== settings.ffmpegPath) {
                    void commitPatch({ ffmpegPath: ffmpegDraft.trim() });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    void commitPatch({ ffmpegPath: ffmpegDraft.trim() });
                  }
                }}
              />
              {ffmpegDraft && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => {
                    setFfmpegDraft("");
                    void commitPatch({ ffmpegPath: "" });
                  }}
                  aria-label="Clear FFmpeg path"
                  title="Reset to PATH auto-detect"
                >
                  <X size={14} />
                </button>
              )}
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => void handleBrowseBinary("ffmpegPath")}
              >
                <FolderOpen size={14} />
                <span>Browse</span>
              </button>
            </div>
          </div>

          <div className={styles.settingRowStacked}>
            <div className={styles.settingCopy}>
              <label htmlFor="ffprobe-path" className={styles.settingLabel}>
                FFprobe Executable Path
              </label>
              <span className={styles.settingHint}>
                Leave empty to use <code>ffprobe</code> from your system PATH.
              </span>
            </div>
            <div className={styles.pathControl}>
              <input
                id="ffprobe-path"
                type="text"
                className={`${styles.input} ${styles.monoInput}`}
                value={ffprobeDraft}
                placeholder="Auto-detect from PATH"
                onChange={(e) => setFfprobeDraft(e.target.value)}
                onBlur={() => {
                  if (ffprobeDraft.trim() !== settings.ffprobePath) {
                    void commitPatch({ ffprobePath: ffprobeDraft.trim() });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    void commitPatch({ ffprobePath: ffprobeDraft.trim() });
                  }
                }}
              />
              {ffprobeDraft && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => {
                    setFfprobeDraft("");
                    void commitPatch({ ffprobePath: "" });
                  }}
                  aria-label="Clear FFprobe path"
                  title="Reset to PATH auto-detect"
                >
                  <X size={14} />
                </button>
              )}
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => void handleBrowseBinary("ffprobePath")}
              >
                <FolderOpen size={14} />
                <span>Browse</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Output & Files */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <HardDrive size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>Output & Files</h2>
              <p className={styles.sectionDesc}>
                Control where exported files default to and what happens when a
                job finishes.
              </p>
            </div>
          </div>
        </div>

        <div className={styles.settingList}>
          <div className={styles.settingRowStacked}>
            <div className={styles.settingCopy}>
              <label
                htmlFor="default-output-dir"
                className={styles.settingLabel}
              >
                Default Output Folder
              </label>
              <span className={styles.settingHint}>
                Starting folder for save dialogs across all tools. Leave empty
                to use each source video's folder.
              </span>
            </div>
            <div className={styles.pathControl}>
              <input
                id="default-output-dir"
                type="text"
                className={`${styles.input} ${styles.monoInput}`}
                value={outputDirDraft}
                placeholder="Same folder as source video"
                onChange={(e) => setOutputDirDraft(e.target.value)}
                onBlur={() => {
                  if (outputDirDraft.trim() !== settings.defaultOutputDir) {
                    void commitPatch({
                      defaultOutputDir: outputDirDraft.trim(),
                    });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    void commitPatch({
                      defaultOutputDir: outputDirDraft.trim(),
                    });
                  }
                }}
              />
              {outputDirDraft && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => {
                    setOutputDirDraft("");
                    void commitPatch({ defaultOutputDir: "" });
                  }}
                  aria-label="Clear default output folder"
                  title="Use source video folder"
                >
                  <X size={14} />
                </button>
              )}
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => void handleBrowseOutputDir()}
              >
                <FolderOpen size={14} />
                <span>Choose Folder</span>
              </button>
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <span className={styles.settingLabel}>Default Save Mode</span>
              <span className={styles.settingHint}>
                Pre-selected destination in Metadata and Rotate Vertical tools.
              </span>
            </div>
            <div
              className={styles.segmented}
              role="radiogroup"
              aria-label="Default save mode"
            >
              {(
                [
                  { value: "new_file", label: "New File" },
                  { value: "overwrite", label: "Overwrite Original" },
                ] as { value: SaveMode; label: string }[]
              ).map((opt) => {
                const active = settings.defaultSaveMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`${styles.segmentedBtn} ${
                      active
                        ? opt.value === "overwrite"
                          ? styles.segmentedBtnDanger
                          : styles.segmentedBtnActive
                        : ""
                    }`}
                    onClick={() =>
                      void commitPatch({ defaultSaveMode: opt.value })
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <span className={styles.settingLabel}>
                Reveal Output in Folder Automatically
              </span>
              <span className={styles.settingHint}>
                Open your file manager to highlight exported files as soon as an
                operation completes.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoRevealOutput}
              aria-label="Reveal output in folder automatically"
              className={`${styles.switch} ${settings.autoRevealOutput ? styles.switchOn : ""}`}
              onClick={() =>
                void commitPatch({
                  autoRevealOutput: !settings.autoRevealOutput,
                })
              }
            >
              <span className={styles.switchThumb} />
            </button>
          </div>
        </div>
      </div>

      {/* Section 3: Encoding & Quality */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <Cpu size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>Encoding & Quality</h2>
              <p className={styles.sectionDesc}>
                Applies whenever Combine, Preview Creator, or Rotate Vertical
                re-encodes video or audio streams.
              </p>
            </div>
          </div>
        </div>

        <div className={styles.settingList}>
          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <label htmlFor="encoding-preset" className={styles.settingLabel}>
                H.264 Encoding Preset
              </label>
              <span className={styles.settingHint}>
                Slower presets produce smaller files at the same quality but
                take longer to encode.
              </span>
            </div>
            <select
              id="encoding-preset"
              className={`${styles.input} ${styles.selectControl}`}
              value={settings.encodingPreset}
              onChange={(e) =>
                void commitPatch({
                  encodingPreset: e.target.value as EncodingPreset,
                })
              }
            >
              {PRESET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.hint}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <label htmlFor="video-crf" className={styles.settingLabel}>
                Video Quality (CRF)
              </label>
              <span className={styles.settingHint}>
                Lower CRF means higher visual fidelity and larger output files
                (14–28).
              </span>
            </div>
            <div className={styles.sliderControl}>
              <input
                id="video-crf"
                type="range"
                className={styles.rangeSlider}
                min={14}
                max={28}
                step={1}
                value={crfDraft}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setCrfDraft(val);
                  scheduleSliderCommit({ videoCrf: val });
                }}
              />
              <span className={styles.sliderValue}>
                <strong>{crfDraft}</strong>
                <span className={styles.sliderBadge}>
                  {describeCrf(crfDraft)}
                </span>
              </span>
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <span className={styles.settingLabel}>Audio Bitrate</span>
              <span className={styles.settingHint}>
                Target bitrate when re-encoding audio to AAC or Opus.
              </span>
            </div>
            <div
              className={styles.segmented}
              role="radiogroup"
              aria-label="Audio bitrate"
            >
              {AUDIO_BITRATES.map((kbps) => {
                const active = settings.audioBitrateKbps === kbps;
                return (
                  <button
                    key={kbps}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`${styles.segmentedBtn} ${active ? styles.segmentedBtnActive : ""}`}
                    onClick={() =>
                      void commitPatch({ audioBitrateKbps: kbps })
                    }
                  >
                    {kbps}k
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Section 4: Tool Defaults */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <Sliders size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>Tool Defaults</h2>
              <p className={styles.sectionDesc}>
                Initial options pre-selected when opening Frame Grabber, Preview
                Creator, and Rotate Vertical.
              </p>
            </div>
          </div>
        </div>

        <div className={styles.settingList}>
          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <label
                htmlFor="default-image-format"
                className={styles.settingLabel}
              >
                Frame Grabber Default Format
              </label>
              <span className={styles.settingHint}>
                Image format selected when capturing still frames or sequences.
              </span>
            </div>
            <select
              id="default-image-format"
              className={`${styles.input} ${styles.selectControl}`}
              value={settings.defaultImageFormat}
              onChange={(e) =>
                void commitPatch({
                  defaultImageFormat: e.target.value as ImageFormat,
                })
              }
            >
              {IMAGE_FORMAT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <label htmlFor="image-quality" className={styles.settingLabel}>
                JPG / WebP Export Quality
              </label>
              <span className={styles.settingHint}>
                Compression quality for lossy still frames and contact sheets
                (60–100%).
              </span>
            </div>
            <div className={styles.sliderControl}>
              <input
                id="image-quality"
                type="range"
                className={styles.rangeSlider}
                min={60}
                max={100}
                step={5}
                value={imageQualityDraft}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setImageQualityDraft(val);
                  scheduleSliderCommit({ imageQuality: val });
                }}
              />
              <span className={styles.sliderValue}>
                <strong>{imageQualityDraft}%</strong>
              </span>
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <label
                htmlFor="default-preview-format"
                className={styles.settingLabel}
              >
                Preview Creator Default Container
              </label>
              <span className={styles.settingHint}>
                Output container selected when creating highlight previews.
              </span>
            </div>
            <select
              id="default-preview-format"
              className={`${styles.input} ${styles.selectControl}`}
              value={settings.defaultPreviewFormat}
              onChange={(e) =>
                void commitPatch({
                  defaultPreviewFormat: e.target.value as PreviewFormat,
                })
              }
            >
              {PREVIEW_FORMAT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <span className={styles.settingLabel}>
                Prefer Lossless Rotation
              </span>
              <span className={styles.settingHint}>
                Use instant display-matrix rotation when supported and no black
                bars are cropped.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.preferLosslessRotate}
              aria-label="Prefer lossless rotation"
              className={`${styles.switch} ${settings.preferLosslessRotate ? styles.switchOn : ""}`}
              onClick={() =>
                void commitPatch({
                  preferLosslessRotate: !settings.preferLosslessRotate,
                })
              }
            >
              <span className={styles.switchThumb} />
            </button>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <span className={styles.settingLabel}>
                Auto-Crop Detected Black Bars
              </span>
              <span className={styles.settingHint}>
                Automatically enable black-bar removal in Rotate Vertical when
                pillarbox/letterbox bars are detected.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoCropBlackBars}
              aria-label="Auto-crop detected black bars"
              className={`${styles.switch} ${settings.autoCropBlackBars ? styles.switchOn : ""}`}
              onClick={() =>
                void commitPatch({
                  autoCropBlackBars: !settings.autoCropBlackBars,
                })
              }
            >
              <span className={styles.switchThumb} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
