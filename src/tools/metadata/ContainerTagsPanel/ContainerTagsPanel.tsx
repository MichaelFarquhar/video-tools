import { useState } from "react";
import { ChevronDown, ChevronRight, Eraser, Plus, Trash2 } from "lucide-react";
import type { MetadataEntry } from "../../../lib/ffmpeg";
import styles from "./ContainerTagsPanel.module.css";

interface FieldDef {
  key: string;
  label: string;
  placeholder: string;
  multiline?: boolean;
}

const PRIMARY_FIELDS: FieldDef[] = [
  { key: "title", label: "Title", placeholder: "Video title" },
  { key: "artist", label: "Artist / Creator", placeholder: "Author or creator" },
  { key: "album", label: "Album / Series", placeholder: "Album or collection" },
  { key: "genre", label: "Genre", placeholder: "Documentary, Music, etc." },
  { key: "date", label: "Date / Year", placeholder: "2026 or 2026-05-14" },
  { key: "language", label: "Language", placeholder: "eng, jpn, spa..." },
  { key: "copyright", label: "Copyright", placeholder: "© 2026 ..." },
  {
    key: "creation_time",
    label: "Creation Time",
    placeholder: "2026-05-14T18:30:00Z",
  },
  {
    key: "comment",
    label: "Comment",
    placeholder: "Short note or comment",
    multiline: true,
  },
  {
    key: "description",
    label: "Description",
    placeholder: "Detailed description or synopsis",
    multiline: true,
  },
];

const EXTRA_STANDARD_FIELDS: FieldDef[] = [
  { key: "album_artist", label: "Album Artist", placeholder: "Album artist" },
  { key: "composer", label: "Composer", placeholder: "Composer" },
  { key: "track", label: "Track", placeholder: "1/10" },
  { key: "show", label: "Show Name", placeholder: "TV show or podcast" },
  { key: "season_number", label: "Season", placeholder: "1" },
  { key: "episode_id", label: "Episode ID", placeholder: "S01E01" },
  { key: "network", label: "Network", placeholder: "Network or studio" },
  { key: "grouping", label: "Grouping", placeholder: "Category or group" },
  { key: "location", label: "Location", placeholder: "+37.7749-122.4194/" },
  { key: "keywords", label: "Keywords", placeholder: "tag1, tag2" },
  { key: "rating", label: "Rating", placeholder: "PG, 5, etc." },
  { key: "encoder", label: "Encoder", placeholder: "Encoding software" },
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
  const [showMoreStandard, setShowMoreStandard] = useState(false);

  const getTagValue = (key: string): string => {
    const found = tags.find((t) => t.key.toLowerCase() === key.toLowerCase());
    return found?.value ?? "";
  };

  const setStandardTag = (key: string, value: string) => {
    const idx = tags.findIndex((t) => t.key.toLowerCase() === key.toLowerCase());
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
          <h2 className={styles.sectionTitle}>Container Tags</h2>
          <p className={styles.sectionSub}>
            Global metadata stored on the video container. Empty fields are
            omitted when saving.
          </p>
        </div>
        <button
          type="button"
          className={styles.ghostDangerBtn}
          onClick={handleStripAll}
          disabled={disabled || tags.length === 0}
          title="Remove all container metadata tags"
        >
          <Eraser size={14} />
          <span>Strip All Tags</span>
        </button>
      </div>

      <div className={styles.fieldGrid}>
        {PRIMARY_FIELDS.map((field) => (
          <label
            key={field.key}
            className={`${styles.field} ${field.multiline ? styles.fullSpan : ""}`}
          >
            <span className={styles.fieldLabel}>
              <span>{field.label}</span>
              <code className={styles.keyCode}>{field.key}</code>
            </span>
            {field.multiline ? (
              <textarea
                className={`${styles.input} ${styles.textarea}`}
                rows={2}
                placeholder={field.placeholder}
                value={getTagValue(field.key)}
                onChange={(e) => setStandardTag(field.key, e.target.value)}
                disabled={disabled}
              />
            ) : (
              <input
                type="text"
                className={styles.input}
                placeholder={field.placeholder}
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
          <span>Extended Media Fields</span>
          {extraPopulatedCount > 0 && (
            <span className={styles.badge}>{extraPopulatedCount} set</span>
          )}
        </button>

        {showMoreStandard && (
          <div className={styles.fieldGrid}>
            {EXTRA_STANDARD_FIELDS.map((field) => (
              <label key={field.key} className={styles.field}>
                <span className={styles.fieldLabel}>
                  <span>{field.label}</span>
                  <code className={styles.keyCode}>{field.key}</code>
                </span>
                <input
                  type="text"
                  className={styles.input}
                  placeholder={field.placeholder}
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
            <h3 className={styles.subTitle}>Custom &amp; Container-Specific Tags</h3>
            <p className={styles.sectionSub}>
              Add arbitrary key-value pairs or edit existing non-standard tags
              from this file.
            </p>
          </div>
          <button
            type="button"
            className={styles.addBtn}
            onClick={handleAddCustom}
            disabled={disabled}
          >
            <Plus size={14} />
            <span>Add Tag</span>
          </button>
        </div>

        {customTags.length === 0 ? (
          <div className={styles.emptyState}>
            No custom tags on this container. Click &ldquo;Add Tag&rdquo; to
            create one.
          </div>
        ) : (
          <div className={styles.kvList}>
            {customTags.map(({ entry, originalIndex }) => (
              <div key={originalIndex} className={styles.kvRow}>
                <input
                  type="text"
                  className={`${styles.input} ${styles.kvKey}`}
                  placeholder="tag_key"
                  value={entry.key}
                  onChange={(e) =>
                    handleCustomKeyChange(originalIndex, e.target.value)
                  }
                  disabled={disabled}
                  aria-label="Custom tag key"
                />
                <input
                  type="text"
                  className={`${styles.input} ${styles.kvValue}`}
                  placeholder="Value"
                  value={entry.value}
                  onChange={(e) =>
                    handleCustomValueChange(originalIndex, e.target.value)
                  }
                  disabled={disabled}
                  aria-label="Custom tag value"
                />
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => handleRemoveCustom(originalIndex)}
                  disabled={disabled}
                  title="Remove tag"
                  aria-label="Remove tag"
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
