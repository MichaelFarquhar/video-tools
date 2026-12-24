import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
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
import { usePointerReorder } from "@hooks/usePointerReorder";
import { Alert } from "@ui/Alert/Alert";
import { Badge } from "@ui/Badge/Badge";
import { Button } from "@ui/Button/Button";
import { CollapsibleSection } from "@ui/CollapsibleSection/CollapsibleSection";
import { IconButton } from "@ui/IconButton/IconButton";
import { Input } from "@ui/Input/Input";
import { PageHeader } from "@ui/PageHeader/PageHeader";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@ui/SegmentedControl/SegmentedControl";
import { Select } from "@ui/Select/Select";
import { Slider } from "@ui/Slider/Slider";
import { Switch } from "@ui/Switch/Switch";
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
  const modulePrevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const moduleOrderRef = useRef<string[]>([]);
  const hiddenModulesRef = useRef<string[]>([]);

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

  const {
    dragIndex: moduleDragIndex,
    targetIndex: moduleInsertIndex,
    rowRefs: moduleRowRefs,
    startReorder: startModuleReorder,
  } = usePointerReorder<string>({
    mode: "insert",
    itemKeys: modulePrefs.moduleOrder,
    onReorder: moveModuleToInsert,
  });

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
  }, [moduleOrderKey, moduleRowRefs]);

  const saveModeOptions: SegmentedOption<SaveMode>[] = [
    { value: "new_file", label: t("settings.output.newFile") },
    {
      value: "overwrite",
      label: t("settings.output.overwrite"),
      tone: "danger",
    },
  ];

  const audioBitrateOptions: SegmentedOption<AudioBitrateKbps>[] =
    AUDIO_BITRATES.map((kbps) => ({
      value: kbps,
      label: t("settings.encoding.audioBitrateOption", { kbps }),
    }));

  return (
    <section className={styles.view}>
      <PageHeader
        title={t("settings.title")}
        icon={<Settings size={14} strokeWidth={2} />}
        actions={
          <>
            {savedIndicator && (
              <Badge variant="success" size="md" role="status">
                <Check size={13} />
                <span>{t("common.saved")}</span>
              </Badge>
            )}
            <Button
              variant="ghost"
              size="sm"
              icon={<RotateCcw size={14} />}
              onClick={() => void handleReset()}
              disabled={atDefaults || isResetting}
              title={t("settings.resetDefaultsTitle")}
            >
              <span>{t("settings.resetDefaults")}</span>
            </Button>
          </>
        }
      />

      {error && (
        <Alert
          variant="danger"
          role="alert"
          icon={<AlertTriangle size={15} />}
        >
          {error}
        </Alert>
      )}

      <div className={styles.sectionStack}>
        {/* Section 1: Language */}
        <CollapsibleSection
          title={t("settings.language.sectionTitle")}
          icon={<Languages size={14} />}
        >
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
              <Select
                id="display-language"
                surface="recessed"
                accent="brand"
                className={styles.selectControl}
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
              </Select>
            </div>
          </div>
        </CollapsibleSection>

        {/* Section 2: Modules */}
        <CollapsibleSection
          title={t("settings.modules.sectionTitle")}
          icon={<LayoutList size={14} />}
        >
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
                    <IconButton
                      aria-label={t("settings.modules.moveUp")}
                      disabled={index === 0 || moduleDragIndex !== null}
                      onClick={() => moveModule(index, index - 1)}
                    >
                      <ArrowUp size={14} />
                    </IconButton>
                    <IconButton
                      aria-label={t("settings.modules.moveDown")}
                      disabled={
                        index === orderedModules.length - 1 ||
                        moduleDragIndex !== null
                      }
                      onClick={() => moveModule(index, index + 1)}
                    >
                      <ArrowDown size={14} />
                    </IconButton>
                    <Switch
                      checked={visible}
                      disabled={moduleDragIndex !== null}
                      aria-label={t("settings.modules.toggleVisibility", {
                        name: t(`tools.${tool.id}.name`),
                      })}
                      onChange={(next) => toggleModuleVisibility(tool.id, next)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </CollapsibleSection>

        {/* Section 3: FFmpeg Engine */}
        <CollapsibleSection
          title={t("settings.engine.title")}
          icon={<Terminal size={14} />}
        >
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
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw size={13} />}
                onClick={onRetryFfmpeg}
              >
                <span>{t("settings.engine.recheck")}</span>
              </Button>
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
                <Input
                  id="ffmpeg-path"
                  type="text"
                  mono
                  surface="recessed"
                  accent="brand"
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
                  <IconButton
                    onClick={() => {
                      setFfmpegDraft("");
                      void commitPatch({ ffmpegPath: "" });
                    }}
                    aria-label={t("settings.engine.clearFfmpeg")}
                    title={t("settings.engine.resetPathTitle")}
                  >
                    <X size={14} />
                  </IconButton>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<FolderOpen size={14} />}
                  onClick={() => void handleBrowseBinary("ffmpegPath")}
                >
                  <span>{t("common.browse")}</span>
                </Button>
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
                <Input
                  id="ffprobe-path"
                  type="text"
                  mono
                  surface="recessed"
                  accent="brand"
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
                  <IconButton
                    onClick={() => {
                      setFfprobeDraft("");
                      void commitPatch({ ffprobePath: "" });
                    }}
                    aria-label={t("settings.engine.clearFfprobe")}
                    title={t("settings.engine.resetPathTitle")}
                  >
                    <X size={14} />
                  </IconButton>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<FolderOpen size={14} />}
                  onClick={() => void handleBrowseBinary("ffprobePath")}
                >
                  <span>{t("common.browse")}</span>
                </Button>
              </div>
            </div>
          </div>
        </CollapsibleSection>

        {/* Section 4: Output & Files */}
        <CollapsibleSection
          title={t("settings.output.title")}
          icon={<HardDrive size={14} />}
        >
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
                <Input
                  id="default-output-dir"
                  type="text"
                  mono
                  surface="recessed"
                  accent="brand"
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
                  <IconButton
                    onClick={() => {
                      setOutputDirDraft("");
                      void commitPatch({ defaultOutputDir: "" });
                    }}
                    aria-label={t("settings.output.clearFolder")}
                    title={t("settings.output.useSourceFolder")}
                  >
                    <X size={14} />
                  </IconButton>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<FolderOpen size={14} />}
                  onClick={() => void handleBrowseOutputDir()}
                >
                  <span>{t("common.chooseFolder")}</span>
                </Button>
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
              <SegmentedControl
                options={saveModeOptions}
                value={settings.defaultSaveMode}
                onChange={(mode) => void commitPatch({ defaultSaveMode: mode })}
                ariaLabel={t("settings.output.saveModeAria")}
                accent="brand"
                surface="recessed"
              />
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
              <Switch
                checked={settings.autoRevealOutput}
                aria-label={t("settings.output.autoRevealAria")}
                onChange={(checked) =>
                  void commitPatch({ autoRevealOutput: checked })
                }
              />
            </div>
          </div>
        </CollapsibleSection>

        {/* Section 5: Encoding & Quality */}
        <CollapsibleSection
          title={t("settings.encoding.title")}
          icon={<Cpu size={14} />}
        >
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
              <Select
                id="encoding-preset"
                surface="recessed"
                accent="brand"
                className={styles.selectControl}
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
              </Select>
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
              <Slider
                id="video-crf"
                min={14}
                max={28}
                step={1}
                value={crfDraft}
                valueLabel={crfDraft}
                badge={describeCrf(t, crfDraft)}
                onChange={(val) => {
                  setCrfDraft(val);
                  scheduleSliderCommit({ videoCrf: val });
                }}
              />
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
              <SegmentedControl
                options={audioBitrateOptions}
                value={settings.audioBitrateKbps}
                onChange={(kbps) => void commitPatch({ audioBitrateKbps: kbps })}
                ariaLabel={t("settings.encoding.audioBitrateAria")}
                accent="brand"
                surface="recessed"
              />
            </div>
          </div>
        </CollapsibleSection>

        {/* Section 6: Tool Defaults */}
        <CollapsibleSection
          title={t("settings.tools.title")}
          icon={<Sliders size={14} />}
        >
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
              <Select
                id="default-image-format"
                surface="recessed"
                accent="brand"
                className={styles.selectControl}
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
              </Select>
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
              <Slider
                id="image-quality"
                min={60}
                max={100}
                step={5}
                value={imageQualityDraft}
                valueLabel={`${imageQualityDraft}%`}
                onChange={(val) => {
                  setImageQualityDraft(val);
                  scheduleSliderCommit({ imageQuality: val });
                }}
              />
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
              <Select
                id="default-preview-format"
                surface="recessed"
                accent="brand"
                className={styles.selectControl}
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
              </Select>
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
              <Switch
                checked={settings.preferLosslessRotate}
                aria-label={t("settings.tools.preferLosslessAria")}
                onChange={(checked) =>
                  void commitPatch({ preferLosslessRotate: checked })
                }
              />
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
              <Switch
                checked={settings.autoCropBlackBars}
                aria-label={t("settings.tools.autoCropAria")}
                onChange={(checked) =>
                  void commitPatch({ autoCropBlackBars: checked })
                }
              />
            </div>
          </div>
        </CollapsibleSection>
      </div>
    </section>
  );
}
