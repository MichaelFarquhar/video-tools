import { useState } from "react";
import { ChevronDown, ChevronRight, Eraser, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type en from "../../../i18n/locales/en.json";
import type { MetadataEntry } from "../../../lib/ffmpeg";
import styles from "./ContainerTagsPanel.module.css";

type ContainerFieldKey = keyof typeof en.tools.metadataUi.fields;

interface FieldDef {
  key: ContainerFieldKey;
  multiline?: boolean;
}

const PRIMARY_FIELDS: FieldDef[] = [
  { key: "title" },
  { key: "artist" },
  { key: "album" },
  { key: "genre" },
  { key: "date" },
  { key: "language" },
  { key: "copyright" },
  { key: "creation_time" },
  { key: "comment", multiline: true },
  { key: "description", multiline: true },
];

const EXTRA_STANDARD_FIELDS: FieldDef[] = [
  { key: "album_artist" },
  { key: "composer" },
  { key: "track" },
  { key: "show" },
  { key: "season_number" },
  { key: "episode_id" },
  { key: "network" },
  { key: "grouping" },
  { key: "location" },
  { key: "keywords" },
  { key: "rating" },
  { key: "encoder" },
];

const STANDARD_KEY_SET = new Set(
  [...PRIMARY_FIELDS, ...EXTRA_STANDARD_FIELDS].map((f) => f.key.toLowerCase()),
);

interface ContainerTagsPanelProps {
  tags: MetadataEntry[];
  disabled?: boolean;
  onChange: (nextTags: MetadataEntry[]) => void;
}

export function ContainerTagsPanel({
  tags,
  disabled = false,
  onChange,
}: ContainerTagsPanelProps) {
  const { t } = useTranslation();
  const [showMoreStandard, setShowMoreStandard] = useState(false);

  const getTagValue = (key: string): string => {
    const found = tags.find(
      (tag) => tag.key.toLowerCase() === key.toLowerCase(),
    );
    return found?.value ?? "";
  };

  const setStandardTag = (key: string, value: string) => {
    const idx = tags.findIndex(
      (tag) => tag.key.toLowerCase() === key.toLowerCase(),
    );
    if (value === "") {
      if (idx >= 0) {
        onChange(tags.filter((_, i) => i !== idx));
      }
      return;
    }
    if (idx >= 0) {
      const next = [...tags];
      next[idx] = { key: next[idx].key, value };
      onChange(next);
    } else {
      onChange([...tags, { key, value }]);
    }
  };

  const customTags = tags
    .map((entry, originalIndex) => ({ entry, originalIndex }))
    .filter(({ entry }) => !STANDARD_KEY_SET.has(entry.key.toLowerCase()));

  const extraPopulatedCount = EXTRA_STANDARD_FIELDS.filter(
    (f) => getTagValue(f.key) !== "",
  ).length;

  const handleCustomKeyChange = (originalIndex: number, nextKey: string) => {
    const next = [...tags];
    next[originalIndex] = { ...next[originalIndex], key: nextKey };
    onChange(next);
  };

  const handleCustomValueChange = (
    originalIndex: number,
    nextValue: string,
  ) => {
    const next = [...tags];
    next[originalIndex] = { ...next[originalIndex], value: nextValue };
    onChange(next);
  };

  const handleRemoveCustom = (originalIndex: number) => {
    onChange(tags.filter((_, i) => i !== originalIndex));
  };

  const handleAddCustom = () => {
    onChange([...tags, { key: "", value: "" }]);
  };

  const handleStripAll = () => {
    onChange([]);
  };

  return (
    <div className={styles.container}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.sectionTitle}>
            {t("tools.metadataUi.container.title")}
          </h2>
          <p className={styles.sectionSub}>
            {t("tools.metadataUi.container.subtitle")}
          </p>
        </div>
        <button
          type="button"
          className={styles.ghostDangerBtn}
          onClick={handleStripAll}
          disabled={disabled || tags.length === 0}
          title={t("tools.metadataUi.container.stripTitle")}
        >
          <Eraser size={14} />
          <span>{t("tools.metadataUi.container.stripAll")}</span>
        </button>
      </div>

      <div className={styles.fieldGrid}>
        {PRIMARY_FIELDS.map((field) => (
          <label
            key={field.key}
            className={`${styles.field} ${field.multiline ? styles.fullSpan : ""}`}
          >
            <span className={styles.fieldLabel}>
              <span>{t(`tools.metadataUi.fields.${field.key}.label`)}</span>
              <code className={styles.keyCode}>{field.key}</code>
            </span>
            {field.multiline ? (
              <textarea
                className={`${styles.input} ${styles.textarea}`}
                rows={2}
                placeholder={t(
                  `tools.metadataUi.fields.${field.key}.placeholder`,
                )}
                value={getTagValue(field.key)}
                onChange={(e) => setStandardTag(field.key, e.target.value)}
                disabled={disabled}
              />
            ) : (
              <input
                type="text"
                className={styles.input}
                placeholder={t(
                  `tools.metadataUi.fields.${field.key}.placeholder`,
                )}
                value={getTagValue(field.key)}
                onChange={(e) => setStandardTag(field.key, e.target.value)}
                disabled={disabled}
              />
            )}
          </label>
        ))}
      </div>

      <div className={styles.collapsibleBlock}>
        <button
          type="button"
          className={styles.collapsibleToggle}
          onClick={() => setShowMoreStandard((prev) => !prev)}
        >
          {showMoreStandard ? (
            <ChevronDown size={15} />
          ) : (
            <ChevronRight size={15} />
          )}
          <span>{t("tools.metadataUi.container.extendedToggle")}</span>
          {extraPopulatedCount > 0 && (
            <span className={styles.badge}>
              {t("tools.metadataUi.container.extendedBadge", {
                count: extraPopulatedCount,
              })}
            </span>
          )}
        </button>

        {showMoreStandard && (
          <div className={styles.fieldGrid}>
            {EXTRA_STANDARD_FIELDS.map((field) => (
              <label key={field.key} className={styles.field}>
                <span className={styles.fieldLabel}>
                  <span>{t(`tools.metadataUi.fields.${field.key}.label`)}</span>
                  <code className={styles.keyCode}>{field.key}</code>
                </span>
                <input
                  type="text"
                  className={styles.input}
                  placeholder={t(
                    `tools.metadataUi.fields.${field.key}.placeholder`,
                  )}
                  value={getTagValue(field.key)}
                  onChange={(e) => setStandardTag(field.key, e.target.value)}
                  disabled={disabled}
                />
              </label>
            ))}
          </div>
        )}
      </div>

      <div className={styles.divider} />

      <div className={styles.customSection}>
        <div className={styles.sectionHeader}>
          <div>
            <h3 className={styles.subTitle}>
              {t("tools.metadataUi.container.customTitle")}
            </h3>
            <p className={styles.sectionSub}>
              {t("tools.metadataUi.container.customSubtitle")}
            </p>
          </div>
          <button
            type="button"
            className={styles.addBtn}
            onClick={handleAddCustom}
            disabled={disabled}
          >
            <Plus size={14} />
            <span>{t("tools.metadataUi.container.addTag")}</span>
          </button>
        </div>

        {customTags.length === 0 ? (
          <div className={styles.emptyState}>
            {t("tools.metadataUi.container.customEmpty")}
          </div>
        ) : (
          <div className={styles.kvList}>
            {customTags.map(({ entry, originalIndex }) => (
              <div key={originalIndex} className={styles.kvRow}>
                <input
                  type="text"
                  className={`${styles.input} ${styles.kvKey}`}
                  placeholder={t("tools.metadataUi.streams.keyPlaceholder")}
                  value={entry.key}
                  onChange={(e) =>
                    handleCustomKeyChange(originalIndex, e.target.value)
                  }
                  disabled={disabled}
                  aria-label={t("tools.metadataUi.container.ariaKey")}
                />
                <input
                  type="text"
                  className={`${styles.input} ${styles.kvValue}`}
                  placeholder={t("tools.metadataUi.streams.valuePlaceholder")}
                  value={entry.value}
                  onChange={(e) =>
                    handleCustomValueChange(originalIndex, e.target.value)
                  }
                  disabled={disabled}
                  aria-label={t("tools.metadataUi.container.ariaValue")}
                />
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => handleRemoveCustom(originalIndex)}
                  disabled={disabled}
                  title={t("tools.metadataUi.container.removeTag")}
                  aria-label={t("tools.metadataUi.container.removeTag")}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
