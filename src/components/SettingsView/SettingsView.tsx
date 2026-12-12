import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Cpu,
  FolderOpen,
  GripVertical,
  HardDrive,
  Languages,
  LayoutList,
  RefreshCw,
  RotateCcw,
  Settings,
  Sliders,
  Terminal,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  type LanguagePreference,
  getLanguagePreference,
  setLanguagePreference,
} from "../../i18n/i18n";
import { SUPPORTED_LANGUAGES, SYSTEM_LANGUAGE } from "../../i18n/languages";
import { translateBackendError } from "../../i18n/messages";
import type { FfmpegStatus, ImageFormat } from "../../lib/ffmpeg";
import {
  type AppSettings,
  type AudioBitrateKbps,
  DEFAULT_SETTINGS,
  type EncodingPreset,
  type PreviewFormat,
  type SaveMode,
} from "../../lib/settings";
import {
  getOrderedTools,
  normalizeModulePrefs,
} from "../../tools/modulePrefs";
import styles from "./SettingsView.module.css";

function sameStringList(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

interface SettingsViewProps {
  settings: AppSettings;
  ffmpegStatus: FfmpegStatus | null;
  inTauri: boolean;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onResetSettings: () => Promise<void>;
  onRetryFfmpeg: () => void;
}

const PRESET_OPTIONS: EncodingPreset[] = [
  "ultrafast",
  "veryfast",
  "fast",
  "medium",
  "slow",
];

const AUDIO_BITRATES: AudioBitrateKbps[] = [128, 192, 256, 320];

const IMAGE_FORMAT_OPTIONS: ImageFormat[] = ["png", "jpg", "webp"];

const PREVIEW_FORMAT_OPTIONS: PreviewFormat[] = ["mp4", "mkv", "webm"];

const SAVE_MODE_OPTIONS: SaveMode[] = ["new_file", "overwrite"];

function describeCrf(t: TFunction, crf: number): string {
  if (crf <= 16) return t("settings.encoding.crfNearLossless");
  if (crf <= 19) return t("settings.encoding.crfHighQuality");
  if (crf <= 23) return t("settings.encoding.crfBalanced");
  return t("settings.encoding.crfCompact");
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
    current.autoCropBlackBars === DEFAULT_SETTINGS.autoCropBlackBars &&
    sameStringList(current.moduleOrder, DEFAULT_SETTINGS.moduleOrder) &&
    sameStringList(current.hiddenModules, DEFAULT_SETTINGS.hiddenModules)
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
  const { t } = useTranslation();
  const [languagePref, setLanguagePref] = useState<LanguagePreference>(
    getLanguagePreference,
  );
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
  const moduleRowRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const modulePrevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const moduleDragIndexRef = useRef<number | null>(null);
  const moduleInsertIndexRef = useRef<number | null>(null);
  const moduleOrderRef = useRef<string[]>([]);
  const hiddenModulesRef = useRef<string[]>([]);
  const [moduleDragIndex, setModuleDragIndex] = useState<number | null>(null);
  /** Insertion slot 0..n (before item i, or after last when n). */
  const [moduleInsertIndex, setModuleInsertIndex] = useState<number | null>(
    null,
  );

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
      setError(translateBackendError(t, err));
    }
  };

  const handleLanguageChange = async (preference: LanguagePreference) => {
    setError(null);
    setLanguagePref(preference);
    await setLanguagePreference(preference);
    flashSaved();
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
      setError(t("settings.errors.browseExec"));
      return;
    }
    const selected = await open({
      title:
        field === "ffmpegPath"
          ? t("settings.engine.selectFfmpeg")
          : t("settings.engine.selectFfprobe"),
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
      setError(t("settings.errors.browseFolders"));
      return;
    }
    const selected = await open({
      title: t("settings.output.selectFolder"),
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
      setError(translateBackendError(t, err));
    } finally {
      setIsResetting(false);
    }
  };

  const atDefaults = isDefaultSettings(settings);
  const modulePrefs = normalizeModulePrefs(settings);
  const orderedModules = getOrderedTools(settings);
  const hiddenModuleSet = new Set(modulePrefs.hiddenModules);
  const moduleOrderKey = modulePrefs.moduleOrder.join("\0");
  moduleOrderRef.current = modulePrefs.moduleOrder;
  hiddenModulesRef.current = modulePrefs.hiddenModules;

  const commitModulePrefs = async (next: {
    moduleOrder: string[];
    hiddenModules: string[];
  }) => {
    const normalized = normalizeModulePrefs(next);
    await commitPatch({
      moduleOrder: normalized.moduleOrder,
      hiddenModules: normalized.hiddenModules,
    });
  };

  const moveModule = (from: number, to: number) => {
    const order = moduleOrderRef.current;
    if (to < 0 || to >= order.length || from === to) return;
    const nextOrder = [...order];
    const [moved] = nextOrder.splice(from, 1);
    nextOrder.splice(to, 0, moved);
    void commitModulePrefs({
      moduleOrder: nextOrder,
      hiddenModules: hiddenModulesRef.current,
    });
  };

  /** `insertAt` is a slot index 0..n in the pre-remove list. */
  const moveModuleToInsert = (from: number, insertAt: number) => {
    const order = moduleOrderRef.current;
    if (from < 0 || from >= order.length) return;
    if (insertAt === from || insertAt === from + 1) return;
    let dest = insertAt;
    if (dest > from) dest -= 1;
    const nextOrder = [...order];
    const [moved] = nextOrder.splice(from, 1);
    nextOrder.splice(dest, 0, moved);
    void commitModulePrefs({
      moduleOrder: nextOrder,
      hiddenModules: hiddenModulesRef.current,
    });
  };

  const resolveModuleInsertIndex = (clientY: number): number => {
    const order = moduleOrderRef.current;
    for (let i = 0; i < order.length; i++) {
      const el = moduleRowRefs.current.get(order[i]);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return i;
    }
    return order.length;
  };

  const toggleModuleVisibility = (toolId: string, visible: boolean) => {
    const hidden = new Set(hiddenModulesRef.current);
    if (visible) {
      hidden.delete(toolId);
    } else {
      hidden.add(toolId);
    }
    void commitModulePrefs({
      moduleOrder: moduleOrderRef.current,
      hiddenModules: [...hidden],
    });
  };

  // Animate each whole module card when order changes (FLIP).
  useLayoutEffect(() => {
    const nextRects = new Map<string, DOMRect>();
    for (const [id, el] of moduleRowRefs.current) {
      nextRects.set(id, el.getBoundingClientRect());
    }

    for (const [id, el] of moduleRowRefs.current) {
      const prev = modulePrevRectsRef.current.get(id);
      const next = nextRects.get(id);
      if (!prev || !next) continue;
      const dy = prev.top - next.top;
      if (Math.abs(dy) < 1) continue;

      el.style.transition = "none";
      el.style.transform = `translateY(${dy}px)`;
      // Force reflow before enabling the transition.
      void el.offsetHeight;
      el.style.transition = "transform 220ms ease";
      el.style.transform = "";

      const clearInlineTransition = (event: TransitionEvent) => {
        if (event.propertyName !== "transform") return;
        el.style.transition = "";
        el.removeEventListener("transitionend", clearInlineTransition);
      };
      el.addEventListener("transitionend", clearInlineTransition);
    }

    modulePrevRectsRef.current = nextRects;
  }, [moduleOrderKey]);

  useEffect(() => {
    if (moduleDragIndex === null) return;

    const handlePointerMove = (e: PointerEvent) => {
      const nextInsert = resolveModuleInsertIndex(e.clientY);
      if (nextInsert !== moduleInsertIndexRef.current) {
        moduleInsertIndexRef.current = nextInsert;
        setModuleInsertIndex(nextInsert);
      }
    };

    const handlePointerUp = () => {
      const from = moduleDragIndexRef.current;
      const insertAt = moduleInsertIndexRef.current;
      moduleDragIndexRef.current = null;
      moduleInsertIndexRef.current = null;
      setModuleDragIndex(null);
      setModuleInsertIndex(null);
      if (from !== null && insertAt !== null) {
        moveModuleToInsert(from, insertAt);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [moduleDragIndex]);

  const startModuleReorder = (index: number, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    moduleDragIndexRef.current = index;
    moduleInsertIndexRef.current = index;
    setModuleDragIndex(index);
    setModuleInsertIndex(index);
  };

  return (
    <section className={styles.view}>
      <header className={styles.header}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <Settings size={14} strokeWidth={2} />
            </span>
            <h1>{t("settings.title")}</h1>
          </div>
          <p className={styles.muted}>{t("settings.description")}</p>
        </div>

        <div className={styles.headerActions}>
          {savedIndicator && (
            <span className={styles.savedPill} role="status">
              <Check size={13} />
              <span>{t("common.saved")}</span>
            </span>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnGhost}`}
            onClick={() => void handleReset()}
            disabled={atDefaults || isResetting}
            title={t("settings.resetDefaultsTitle")}
          >
            <RotateCcw size={14} />
            <span>{t("settings.resetDefaults")}</span>
          </button>
        </div>
      </header>

      {error && (
        <div className={styles.errorBanner} role="alert">
          <AlertTriangle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* Section 1: Language */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <Languages size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>
                {t("settings.language.sectionTitle")}
              </h2>
              <p className={styles.sectionDesc}>
                {t("settings.language.sectionDesc")}
              </p>
            </div>
          </div>
        </div>

        <div className={styles.settingList}>
          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <label htmlFor="display-language" className={styles.settingLabel}>
                {t("settings.language.label")}
              </label>
              <span className={styles.settingHint}>
                {t("settings.language.hint")}
              </span>
            </div>
            <select
              id="display-language"
              className={`${styles.input} ${styles.selectControl}`}
              aria-label={t("settings.language.ariaLabel")}
              value={languagePref}
              onChange={(e) => void handleLanguageChange(e.target.value)}
            >
              <option value={SYSTEM_LANGUAGE}>
                {t("settings.language.systemDefault")}
              </option>
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code} lang={lang.code}>
                  {lang.nativeLabel}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Section 2: Modules */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <LayoutList size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>
                {t("settings.modules.sectionTitle")}
              </h2>
              <p className={styles.sectionDesc}>
                {t("settings.modules.sectionDesc")}
              </p>
            </div>
          </div>
        </div>

        <ul
          className={`${styles.moduleList} ${
            moduleDragIndex !== null ? styles.moduleListReordering : ""
          }`}
        >
          {orderedModules.map((tool, index) => {
            const Icon = tool.icon;
            const visible = !hiddenModuleSet.has(tool.id);
            const isDragging = moduleDragIndex === index;
            const showDropLine =
              moduleDragIndex !== null &&
              moduleInsertIndex !== null &&
              moduleInsertIndex !== moduleDragIndex &&
              moduleInsertIndex !== moduleDragIndex + 1;
            const dropBefore =
              showDropLine && moduleInsertIndex === index;
            const dropAfter =
              showDropLine &&
              index === orderedModules.length - 1 &&
              moduleInsertIndex === orderedModules.length;
            return (
              <li
                key={tool.id}
                ref={(el) => {
                  if (el) moduleRowRefs.current.set(tool.id, el);
                  else moduleRowRefs.current.delete(tool.id);
                }}
                className={[
                  styles.moduleRow,
                  visible ? "" : styles.moduleRowHidden,
                  isDragging ? styles.moduleRowDragging : "",
                  dropBefore ? styles.moduleDropBefore : "",
                  dropAfter ? styles.moduleDropAfter : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                data-tool-color={tool.color}
              >
                <button
                  type="button"
                  className={styles.moduleDragHandle}
                  aria-label={t("settings.modules.drag", {
                    name: t(`tools.${tool.id}.name`),
                  })}
                  onPointerDown={(e) => startModuleReorder(index, e)}
                >
                  <GripVertical size={15} />
                </button>
                <span className={styles.moduleIcon} aria-hidden="true">
                  <Icon size={16} strokeWidth={2} />
                </span>
                <span className={styles.moduleName}>
                  {t(`tools.${tool.id}.name`)}
                </span>
                <div className={styles.moduleActions}>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label={t("settings.modules.moveUp")}
                    disabled={index === 0 || moduleDragIndex !== null}
                    onClick={() => moveModule(index, index - 1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label={t("settings.modules.moveDown")}
                    disabled={
                      index === orderedModules.length - 1 ||
                      moduleDragIndex !== null
                    }
                    onClick={() => moveModule(index, index + 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={visible}
                    aria-label={t("settings.modules.toggleVisibility", {
                      name: t(`tools.${tool.id}.name`),
                    })}
                    className={`${styles.switch} ${
                      visible ? styles.switchOn : ""
                    }`}
                    disabled={moduleDragIndex !== null}
                    onClick={() => toggleModuleVisibility(tool.id, !visible)}
                  >
                    <span className={styles.switchThumb} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Section 3: FFmpeg Engine */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <Terminal size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>
                {t("settings.engine.title")}
              </h2>
              <p className={styles.sectionDesc}>{t("settings.engine.desc")}</p>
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
                  ? t("settings.engine.browserPreview")
                  : ffmpegStatus === null
                    ? t("settings.engine.checking")
                    : ffmpegStatus.available
                      ? t("settings.engine.ready")
                      : t("settings.engine.notDetected")}
                {inTauri && ffmpegStatus && (
                  <span className={styles.statusMeta}>
                    {ffmpegStatus.ffprobeAvailable
                      ? t("settings.engine.ffprobeAvailable")
                      : t("settings.engine.ffprobeMissing")}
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
              <span>{t("settings.engine.recheck")}</span>
            </button>
          )}
        </div>

        <div className={styles.settingList}>
          <div className={styles.settingRowStacked}>
            <div className={styles.settingCopy}>
              <label htmlFor="ffmpeg-path" className={styles.settingLabel}>
                {t("settings.engine.ffmpegPath")}
              </label>
              <span className={styles.settingHint}>
                {t("settings.engine.ffmpegPathHint")}
              </span>
            </div>
            <div className={styles.pathControl}>
              <input
                id="ffmpeg-path"
                type="text"
                className={`${styles.input} ${styles.monoInput}`}
                value={ffmpegDraft}
                placeholder={t("settings.engine.pathPlaceholder")}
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
                  aria-label={t("settings.engine.clearFfmpeg")}
                  title={t("settings.engine.resetPathTitle")}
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
                <span>{t("common.browse")}</span>
              </button>
            </div>
          </div>

          <div className={styles.settingRowStacked}>
            <div className={styles.settingCopy}>
              <label htmlFor="ffprobe-path" className={styles.settingLabel}>
                {t("settings.engine.ffprobePath")}
              </label>
              <span className={styles.settingHint}>
                {t("settings.engine.ffprobePathHint")}
              </span>
            </div>
            <div className={styles.pathControl}>
              <input
                id="ffprobe-path"
                type="text"
                className={`${styles.input} ${styles.monoInput}`}
                value={ffprobeDraft}
                placeholder={t("settings.engine.pathPlaceholder")}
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
                  aria-label={t("settings.engine.clearFfprobe")}
                  title={t("settings.engine.resetPathTitle")}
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
                <span>{t("common.browse")}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Output & Files */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <HardDrive size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>
                {t("settings.output.title")}
              </h2>
              <p className={styles.sectionDesc}>{t("settings.output.desc")}</p>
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
                {t("settings.output.defaultFolder")}
              </label>
              <span className={styles.settingHint}>
                {t("settings.output.defaultFolderHint")}
              </span>
            </div>
            <div className={styles.pathControl}>
              <input
                id="default-output-dir"
                type="text"
                className={`${styles.input} ${styles.monoInput}`}
                value={outputDirDraft}
                placeholder={t("settings.output.folderPlaceholder")}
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
                  aria-label={t("settings.output.clearFolder")}
                  title={t("settings.output.useSourceFolder")}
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
                <span>{t("common.chooseFolder")}</span>
              </button>
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <span className={styles.settingLabel}>
                {t("settings.output.saveMode")}
              </span>
              <span className={styles.settingHint}>
                {t("settings.output.saveModeHint")}
              </span>
            </div>
            <div
              className={styles.segmented}
              role="radiogroup"
              aria-label={t("settings.output.saveModeAria")}
            >
              {SAVE_MODE_OPTIONS.map((mode) => {
                const active = settings.defaultSaveMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`${styles.segmentedBtn} ${
                      active
                        ? mode === "overwrite"
                          ? styles.segmentedBtnDanger
                          : styles.segmentedBtnActive
                        : ""
                    }`}
                    onClick={() => void commitPatch({ defaultSaveMode: mode })}
                  >
                    {mode === "overwrite"
                      ? t("settings.output.overwrite")
                      : t("settings.output.newFile")}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <span className={styles.settingLabel}>
                {t("settings.output.autoReveal")}
              </span>
              <span className={styles.settingHint}>
                {t("settings.output.autoRevealHint")}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoRevealOutput}
              aria-label={t("settings.output.autoRevealAria")}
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

      {/* Section 4: Encoding & Quality */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <Cpu size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>
                {t("settings.encoding.title")}
              </h2>
              <p className={styles.sectionDesc}>
                {t("settings.encoding.desc")}
              </p>
            </div>
          </div>
        </div>

        <div className={styles.settingList}>
          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <label htmlFor="encoding-preset" className={styles.settingLabel}>
                {t("settings.encoding.preset")}
              </label>
              <span className={styles.settingHint}>
                {t("settings.encoding.presetHint")}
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
              {PRESET_OPTIONS.map((preset) => (
                <option key={preset} value={preset}>
                  {t(`settings.encoding.presets.${preset}`)} —{" "}
                  {t(`settings.encoding.presets.${preset}Hint`)}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <label htmlFor="video-crf" className={styles.settingLabel}>
                {t("settings.encoding.crf")}
              </label>
              <span className={styles.settingHint}>
                {t("settings.encoding.crfHint")}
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
                  {describeCrf(t, crfDraft)}
                </span>
              </span>
            </div>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <span className={styles.settingLabel}>
                {t("settings.encoding.audioBitrate")}
              </span>
              <span className={styles.settingHint}>
                {t("settings.encoding.audioBitrateHint")}
              </span>
            </div>
            <div
              className={styles.segmented}
              role="radiogroup"
              aria-label={t("settings.encoding.audioBitrateAria")}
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
                    {t("settings.encoding.audioBitrateOption", { kbps })}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Section 5: Tool Defaults */}
      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span className={styles.sectionIcon}>
              <Sliders size={14} />
            </span>
            <div>
              <h2 className={styles.sectionTitle}>
                {t("settings.tools.title")}
              </h2>
              <p className={styles.sectionDesc}>{t("settings.tools.desc")}</p>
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
                {t("settings.tools.imageFormat")}
              </label>
              <span className={styles.settingHint}>
                {t("settings.tools.imageFormatHint")}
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
              {IMAGE_FORMAT_OPTIONS.map((format) => (
                <option key={format} value={format}>
                  {t(`settings.formats.${format}`)}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <label htmlFor="image-quality" className={styles.settingLabel}>
                {t("settings.tools.imageQuality")}
              </label>
              <span className={styles.settingHint}>
                {t("settings.tools.imageQualityHint")}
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
                {t("settings.tools.previewFormat")}
              </label>
              <span className={styles.settingHint}>
                {t("settings.tools.previewFormatHint")}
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
              {PREVIEW_FORMAT_OPTIONS.map((format) => (
                <option key={format} value={format}>
                  {t(`settings.formats.${format}`)}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <span className={styles.settingLabel}>
                {t("settings.tools.preferLossless")}
              </span>
              <span className={styles.settingHint}>
                {t("settings.tools.preferLosslessHint")}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.preferLosslessRotate}
              aria-label={t("settings.tools.preferLosslessAria")}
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
                {t("settings.tools.autoCrop")}
              </span>
              <span className={styles.settingHint}>
                {t("settings.tools.autoCropHint")}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoCropBlackBars}
              aria-label={t("settings.tools.autoCropAria")}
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
