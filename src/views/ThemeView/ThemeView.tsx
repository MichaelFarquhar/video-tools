import { useId, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  Crop,
  Download,
  Eraser,
  FilePlus2,
  FlipHorizontal2,
  FolderOpen,
  Info,
  Layers,
  Palette,
  Plus,
  RotateCw,
  Save,
  ShieldCheck,
  Sparkles,
  Tags,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert } from "@ui/Alert/Alert";
import { Badge } from "@ui/Badge/Badge";
import { Button } from "@ui/Button/Button";
import { Card } from "@ui/Card/Card";
import { Chip } from "@ui/Chip/Chip";
import { CollapsibleSection } from "@ui/CollapsibleSection/CollapsibleSection";
import { Field } from "@ui/Field/Field";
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
import { type TabItem, Tabs } from "@ui/Tabs/Tabs";
import { Textarea } from "@ui/Textarea/Textarea";
import { ProgressBar } from "@ui/ProgressBar/ProgressBar";
import type { ToolColor } from "../../tools/types";
import styles from "./ThemeView.module.css";

type AccentPreview = "default" | ToolColor;

const ACCENT_OPTIONS = [
  { value: "default", labelKey: "theme.accents.default" },
  { value: "cyan", labelKey: "theme.accents.cyan" },
  { value: "orange", labelKey: "theme.accents.orange" },
  { value: "violet", labelKey: "theme.accents.violet" },
  { value: "rose", labelKey: "theme.accents.rose" },
  { value: "emerald", labelKey: "theme.accents.emerald" },
] as const satisfies readonly { value: AccentPreview; labelKey: string }[];

export function ThemeView() {
  const { t } = useTranslation();
  const idPrefix = useId();

  const [toolColor, setToolColor] = useState<AccentPreview>("default");
  const [surfaceTab, setSurfaceTab] = useState<"container" | "streams" | "chapters">("container");
  const [recessedTab, setRecessedTab] = useState<"rotate" | "flip" | "crop">("rotate");
  const [brandSegment, setBrandSegment] = useState<"new_file" | "overwrite">("new_file");
  const [toolSegment, setToolSegment] = useState<"lossless" | "reencode">("lossless");
  const [bitrateSegment, setBitrateSegment] = useState<number>(192);
  const [switchA, setSwitchA] = useState(true);
  const [switchB, setSwitchB] = useState(false);
  const [crfValue, setCrfValue] = useState(20);
  const [qualityValue, setQualityValue] = useState(85);
  const [progressValue, setProgressValue] = useState(64);
  const [textValue, setTextValue] = useState("");
  const [monoValue, setMonoValue] = useState("/usr/local/bin/ffmpeg");
  const [numValue, setNumValue] = useState(1920);
  const [textareaValue, setTextareaValue] = useState("");
  const [selectValue, setSelectValue] = useState("mp4");
  const [activeChips, setActiveChips] = useState<Set<string>>(
    () => new Set(["16:9", "audio", "default"]),
  );

  const toggleChip = (key: string) => {
    setActiveChips((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const countTabs: TabItem<"container" | "streams" | "chapters">[] = [
    {
      id: "container",
      label: t("theme.tabs.container"),
      icon: <Tags size={14} />,
      count: 6,
    },
    {
      id: "streams",
      label: t("theme.tabs.streams"),
      icon: <Layers size={14} />,
      count: 2,
    },
    {
      id: "chapters",
      label: t("theme.tabs.chapters"),
      icon: <Bookmark size={14} />,
      count: 0,
    },
  ];

  const indicatorTabs: TabItem<"rotate" | "flip" | "crop">[] = [
    {
      id: "rotate",
      label: t("theme.tabs.rotate"),
      icon: <RotateCw size={15} />,
      hasIndicator: true,
    },
    {
      id: "flip",
      label: t("theme.tabs.flip"),
      icon: <FlipHorizontal2 size={15} />,
    },
    {
      id: "crop",
      label: t("theme.tabs.crop"),
      icon: <Crop size={15} />,
      hasIndicator: true,
    },
  ];

  const saveModeOptions: SegmentedOption<"new_file" | "overwrite">[] = [
    {
      value: "new_file",
      label: t("common.saveAsNewFile"),
      icon: <FilePlus2 size={14} />,
    },
    {
      value: "overwrite",
      label: t("common.overwriteOriginal"),
      icon: <Save size={14} />,
      tone: "warning",
    },
  ];

  const methodOptions: SegmentedOption<"lossless" | "reencode">[] = [
    { value: "lossless", label: t("theme.segmented.lossless") },
    { value: "reencode", label: t("theme.segmented.reencode"), tone: "danger" },
  ];

  const bitrateOptions: SegmentedOption<number>[] = [
    { value: 128, label: "128k" },
    { value: 192, label: "192k" },
    { value: 256, label: "256k" },
    { value: 320, label: "320k" },
  ];

  return (
    <section
      className={styles.view}
      data-tool-color={toolColor === "default" ? undefined : toolColor}
    >
      <PageHeader
        title={t("theme.title")}
        subtitle={t("theme.subtitle")}
        icon={<Palette size={14} strokeWidth={2} />}
        accent={toolColor === "default" ? "brand" : "tool"}
        actions={
          <Badge variant={toolColor === "default" ? "accent" : "tool"} size="md">
            {t("theme.debugBadge")}
          </Badge>
        }
      />

      {/* Tool Accent Preview Bar */}
      <Card variant="recessed" padding="sm">
        <div className={styles.accentBar}>
          <span className={styles.accentLabel}>{t("theme.accentLabel")}</span>
          <div className={styles.row}>
            {ACCENT_OPTIONS.map((opt) => (
              <Chip
                key={opt.value}
                size="sm"
                active={toolColor === opt.value}
                onClick={() => setToolColor(opt.value)}
              >
                {t(opt.labelKey)}
              </Chip>
            ))}
          </div>
        </div>
      </Card>

      {/* 1. Buttons */}
      <Card>
        <h2 className={styles.sectionTitle}>{t("theme.sections.buttons")}</h2>
        <div className={styles.group}>
          <span className={styles.subLabel}>{t("theme.labels.medium")}</span>
          <div className={styles.row}>
            <Button variant="primary" icon={<Download size={15} />}>
              <span>{t("theme.buttons.primary")}</span>
            </Button>
            <Button variant="secondary" icon={<FolderOpen size={15} />}>
              <span>{t("theme.buttons.secondary")}</span>
            </Button>
            <Button variant="ghost" icon={<Trash2 size={15} />}>
              <span>{t("theme.buttons.ghost")}</span>
            </Button>
            <Button variant="ghostDanger" icon={<Eraser size={15} />}>
              <span>{t("theme.buttons.ghostDanger")}</span>
            </Button>
            <Button variant="primary" loading>
              <span>{t("theme.buttons.loading")}</span>
            </Button>
            <Button variant="primary" disabled>
              <span>{t("theme.buttons.disabled")}</span>
            </Button>
          </div>
        </div>

        <div className={styles.group}>
          <span className={styles.subLabel}>{t("theme.labels.small")}</span>
          <div className={styles.row}>
            <Button variant="primary" size="sm" icon={<Plus size={14} />}>
              <span>{t("theme.buttons.primary")}</span>
            </Button>
            <Button variant="secondary" size="sm" icon={<Plus size={14} />}>
              <span>{t("theme.buttons.secondary")}</span>
            </Button>
            <Button variant="ghost" size="sm">
              <span>{t("theme.buttons.ghost")}</span>
            </Button>
            <Button variant="ghostDanger" size="sm" icon={<Eraser size={14} />}>
              <span>{t("theme.buttons.ghostDanger")}</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* 2. Icon Buttons */}
      <Card>
        <h2 className={styles.sectionTitle}>{t("theme.sections.iconButtons")}</h2>
        <div className={styles.row}>
          <IconButton aria-label={t("theme.iconButtons.moveUp")}>
            <ArrowUp size={14} />
          </IconButton>
          <IconButton aria-label={t("theme.iconButtons.moveDown")}>
            <ArrowDown size={14} />
          </IconButton>
          <IconButton variant="danger" aria-label={t("theme.iconButtons.delete")}>
            <Trash2 size={14} />
          </IconButton>
          <IconButton variant="ghost" aria-label={t("theme.iconButtons.dismiss")}>
            <X size={14} />
          </IconButton>
          <IconButton size="sm" aria-label={t("theme.iconButtons.smallDefault")}>
            <ArrowUp size={14} />
          </IconButton>
          <IconButton
            size="sm"
            variant="danger"
            aria-label={t("theme.iconButtons.smallDanger")}
          >
            <X size={14} />
          </IconButton>
          <IconButton disabled aria-label={t("theme.iconButtons.disabled")}>
            <Trash2 size={14} />
          </IconButton>
        </div>
      </Card>

      {/* 3. Tabs */}
      <Card>
        <h2 className={styles.sectionTitle}>{t("theme.sections.tabs")}</h2>
        <div className={styles.stack}>
          <div className={styles.group}>
            <span className={styles.subLabel}>{t("theme.tabs.withCounts")}</span>
            <Tabs
              tabs={countTabs}
              value={surfaceTab}
              onChange={setSurfaceTab}
              ariaLabel={t("theme.tabs.withCounts")}
              surface="surface"
            />
          </div>
          <div className={styles.group}>
            <span className={styles.subLabel}>
              {t("theme.tabs.withIndicators")}
            </span>
            <Tabs
              tabs={indicatorTabs}
              value={recessedTab}
              onChange={setRecessedTab}
              ariaLabel={t("theme.tabs.withIndicators")}
              surface="recessed"
            />
          </div>
        </div>
      </Card>

      {/* 4. Segmented Controls */}
      <Card>
        <h2 className={styles.sectionTitle}>{t("theme.sections.segmented")}</h2>
        <div className={styles.stack}>
          <div className={styles.row}>
            <SegmentedControl
              options={saveModeOptions}
              value={brandSegment}
              onChange={setBrandSegment}
              ariaLabel={t("theme.segmented.saveModeAria")}
              accent="tool"
              surface="recessed"
            />
            <SegmentedControl
              options={methodOptions}
              value={toolSegment}
              onChange={setToolSegment}
              ariaLabel={t("theme.segmented.methodAria")}
              accent="brand"
              surface="recessed"
            />
            <SegmentedControl
              options={bitrateOptions}
              value={bitrateSegment}
              onChange={setBitrateSegment}
              ariaLabel={t("theme.segmented.bitrateAria")}
              accent="brand"
              surface="recessed"
            />
            <SegmentedControl
              options={bitrateOptions}
              value={bitrateSegment}
              onChange={setBitrateSegment}
              ariaLabel={t("theme.segmented.disabledAria")}
              disabled
            />
          </div>
        </div>
      </Card>

      {/* 5. Switches & Sliders */}
      <Card>
        <h2 className={styles.sectionTitle}>
          {t("theme.sections.switchesAndSliders")}
        </h2>
        <div className={styles.splitGrid}>
          <div className={styles.group}>
            <span className={styles.subLabel}>{t("theme.labels.switches")}</span>
            <div className={styles.row}>
              <label className={styles.switchItem}>
                <Switch
                  checked={switchA}
                  onChange={setSwitchA}
                  aria-label={t("theme.switches.active")}
                />
                <span>{t("theme.switches.active")}</span>
              </label>
              <label className={styles.switchItem}>
                <Switch
                  checked={switchB}
                  onChange={setSwitchB}
                  aria-label={t("theme.switches.inactive")}
                />
                <span>{t("theme.switches.inactive")}</span>
              </label>
              <label className={styles.switchItem}>
                <Switch
                  checked
                  disabled
                  onChange={() => {}}
                  aria-label={t("theme.switches.disabled")}
                />
                <span>{t("theme.switches.disabled")}</span>
              </label>
            </div>
          </div>

          <div className={styles.group}>
            <span className={styles.subLabel}>{t("theme.labels.sliders")}</span>
            <div className={styles.stack}>
              <Slider
                min={14}
                max={28}
                step={1}
                value={crfValue}
                valueLabel={crfValue}
                badge={t("theme.sliders.balanced")}
                aria-label={t("theme.sliders.crfAria")}
                onChange={setCrfValue}
              />
              <Slider
                min={60}
                max={100}
                step={5}
                value={qualityValue}
                valueLabel={`${qualityValue}%`}
                aria-label={t("theme.sliders.qualityAria")}
                onChange={setQualityValue}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* 6. Inputs, Textareas & Selects */}
      <Card>
        <h2 className={styles.sectionTitle}>{t("theme.sections.inputs")}</h2>
        <div className={styles.fieldGrid}>
          <Field
            label={t("theme.inputs.textLabel")}
            htmlFor={`${idPrefix}-text`}
            code="title"
          >
            <Input
              id={`${idPrefix}-text`}
              type="text"
              placeholder={t("theme.inputs.textPlaceholder")}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
            />
          </Field>

          <Field
            label={t("theme.inputs.monoLabel")}
            htmlFor={`${idPrefix}-mono`}
            hint={t("theme.inputs.monoHint")}
          >
            <Input
              id={`${idPrefix}-mono`}
              type="text"
              mono
              surface="recessed"
              accent="brand"
              value={monoValue}
              onChange={(e) => setMonoValue(e.target.value)}
            />
          </Field>

          <Field
            label={t("theme.inputs.numberLabel")}
            htmlFor={`${idPrefix}-num`}
          >
            <Input
              id={`${idPrefix}-num`}
              type="number"
              mono
              surface="recessed"
              value={numValue}
              onChange={(e) => setNumValue(Number(e.target.value) || 0)}
            />
          </Field>

          <Field
            label={t("theme.inputs.selectLabel")}
            htmlFor={`${idPrefix}-select`}
          >
            <Select
              id={`${idPrefix}-select`}
              value={selectValue}
              onChange={(e) => setSelectValue(e.target.value)}
            >
              <option value="mp4">MP4 (H.264)</option>
              <option value="mkv">MKV (H.264)</option>
              <option value="webm">WebM (VP9)</option>
            </Select>
          </Field>

          <Field
            label={t("theme.inputs.disabledLabel")}
            htmlFor={`${idPrefix}-disabled`}
          >
            <Input
              id={`${idPrefix}-disabled`}
              type="text"
              value={t("theme.inputs.disabledValue")}
              disabled
            />
          </Field>

          <Field
            label={t("theme.inputs.textareaLabel")}
            htmlFor={`${idPrefix}-textarea`}
            className={styles.fullSpan}
          >
            <Textarea
              id={`${idPrefix}-textarea`}
              rows={2}
              placeholder={t("theme.inputs.textareaPlaceholder")}
              value={textareaValue}
              onChange={(e) => setTextareaValue(e.target.value)}
            />
          </Field>
        </div>
      </Card>

      {/* 7. Chips & Badges */}
      <Card>
        <h2 className={styles.sectionTitle}>
          {t("theme.sections.chipsAndBadges")}
        </h2>
        <div className={styles.group}>
          <span className={styles.subLabel}>{t("theme.labels.chips")}</span>
          <div className={styles.row}>
            {(["16:9", "9:16", "1:1"] as const).map((ratio) => (
              <Chip
                key={ratio}
                active={activeChips.has(ratio)}
                onClick={() => toggleChip(ratio)}
              >
                {ratio}
              </Chip>
            ))}
            <Chip
              active={activeChips.has("audio")}
              onClick={() => toggleChip("audio")}
            >
              <Volume2 size={14} />
              <span>{t("theme.chips.includeAudio")}</span>
            </Chip>
            <Chip
              size="sm"
              active={activeChips.has("default")}
              onClick={() => toggleChip("default")}
            >
              <span>{t("theme.chips.removable")}</span>
              <X size={12} />
            </Chip>
            <Chip accent="brand" active>
              {t("theme.chips.brandActive")}
            </Chip>
            <Chip disabled>{t("theme.buttons.disabled")}</Chip>
          </div>
        </div>

        <div className={styles.group}>
          <span className={styles.subLabel}>{t("theme.labels.badges")}</span>
          <div className={styles.row}>
            <Badge variant="neutral">{t("theme.badges.neutral")}</Badge>
            <Badge variant="accent">{t("theme.badges.accent")}</Badge>
            <Badge variant="tool">
              <Sparkles size={11} />
              <span>{t("theme.badges.tool")}</span>
            </Badge>
            <Badge variant="success">{t("theme.badges.success")}</Badge>
            <Badge variant="warning">{t("theme.badges.warning")}</Badge>
            <Badge variant="danger">{t("theme.badges.danger")}</Badge>
            <Badge variant="success" size="md">
              {t("theme.badges.medium")}
            </Badge>
          </div>
        </div>
      </Card>

      {/* 8. Alerts */}
      <Card>
        <h2 className={styles.sectionTitle}>{t("theme.sections.alerts")}</h2>
        <div className={styles.stack}>
          <Alert variant="info" icon={<Info size={16} />}>
            {t("theme.alerts.info")}
          </Alert>
          <Alert variant="tool" icon={<ShieldCheck size={16} />}>
            {t("theme.alerts.tool")}
          </Alert>
          <Alert
            variant="success"
            icon={<CheckCircle2 size={16} />}
            action={
              <Button variant="secondary" size="sm" icon={<FolderOpen size={14} />}>
                <span>{t("common.showInFolder")}</span>
              </Button>
            }
          >
            {t("theme.alerts.success")}
          </Alert>
          <Alert variant="warning" icon={<AlertTriangle size={16} />}>
            {t("theme.alerts.warning")}
          </Alert>
          <Alert variant="danger" icon={<AlertTriangle size={16} />}>
            {t("theme.alerts.danger")}
          </Alert>
        </div>
      </Card>

      {/* 9. Cards & Collapsible Sections */}
      <div className={styles.stack}>
        <div className={styles.cardRow}>
          <Card variant="default" padding="md">
            <strong className={styles.cardLabel}>{t("theme.cards.default")}</strong>
            <p className={styles.cardCopy}>{t("theme.cards.defaultDesc")}</p>
          </Card>
          <Card variant="recessed" padding="md">
            <strong className={styles.cardLabel}>{t("theme.cards.recessed")}</strong>
            <p className={styles.cardCopy}>{t("theme.cards.recessedDesc")}</p>
          </Card>
          <Card variant="dashed" padding="md">
            <strong className={styles.cardLabel}>{t("theme.cards.dashed")}</strong>
            <p className={styles.cardCopy}>{t("theme.cards.dashedDesc")}</p>
          </Card>
        </div>

        <CollapsibleSection
          title={t("theme.collapsible.openTitle")}
          icon={<Palette size={14} />}
          defaultOpen
        >
          <p className={styles.cardCopy}>{t("theme.collapsible.body")}</p>
        </CollapsibleSection>

        <CollapsibleSection
          title={t("theme.collapsible.collapsedTitle")}
          icon={<Layers size={14} />}
          defaultOpen={false}
        >
          <p className={styles.cardCopy}>{t("theme.collapsible.body")}</p>
        </CollapsibleSection>
      </div>

      {/* 10. Progress Bars */}
      <Card>
        <h2 className={styles.sectionTitle}>{t("theme.sections.progress")}</h2>
        <div className={styles.stack}>
          <Slider
            min={0}
            max={100}
            step={1}
            value={progressValue}
            valueLabel={`${progressValue}%`}
            aria-label={t("theme.progress.previewAria")}
            onChange={setProgressValue}
          />
          <ProgressBar
            percent={progressValue}
            label={t("theme.progress.determinate")}
            detail="2.4x"
          />
          <ProgressBar
            percent={null}
            label={t("theme.progress.indeterminate")}
          />
          <ProgressBar
            percent={100}
            tone="success"
            icon={<CheckCircle2 size={14} />}
            label={t("theme.progress.completed")}
          />
          <ProgressBar
            variant="inline"
            tone="brand"
            size="sm"
            showSpinner={false}
            percent={progressValue}
            label={t("theme.progress.inline")}
          />
        </div>
      </Card>
    </section>
  );
}
