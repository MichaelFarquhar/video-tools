import {
  Database,
  Film,
  Plus,
  Subtitles,
  Trash2,
  Volume2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { MetadataEntry, StreamMetadata } from "../../../lib/ffmpeg";
import styles from "./StreamsPanel.module.css";

const DISPOSITION_FLAGS = [
  "default",
  "forced",
  "comment",
  "hearing_impaired",
  "visual_impaired",
  "dub",
  "original",
  "lyrics",
  "karaoke",
  "clean_effects",
] as const;

const QUICK_STREAM_KEYS = new Set(["title", "language", "handler_name"]);

interface StreamsPanelProps {
  streams: StreamMetadata[];
  disabled?: boolean;
  onChange: (nextStreams: StreamMetadata[]) => void;
}

function StreamIcon({ type }: { type: string }) {
  switch (type) {
    case "video":
      return <Film size={14} />;
    case "audio":
      return <Volume2 size={14} />;
    case "subtitle":
      return <Subtitles size={14} />;
    default:
      return <Database size={14} />;
  }
}

export function StreamsPanel({
  streams,
  disabled = false,
  onChange,
}: StreamsPanelProps) {
  const { t } = useTranslation();
  const editableStreams = streams.filter((s) => !s.isAttachedPic);

  const updateStream = (
    streamIndex: number,
    updater: (stream: StreamMetadata) => StreamMetadata,
  ) => {
    onChange(
      streams.map((s) => (s.index === streamIndex ? updater(s) : s)),
    );
  };

  const getTag = (tags: MetadataEntry[], key: string): string => {
    return (
      tags.find((tag) => tag.key.toLowerCase() === key.toLowerCase())
        ?.value ?? ""
    );
  };

  const setQuickTag = (streamIndex: number, key: string, value: string) => {
    updateStream(streamIndex, (stream) => {
      const idx = stream.tags.findIndex(
        (tag) => tag.key.toLowerCase() === key.toLowerCase(),
      );
      if (value === "") {
        return {
          ...stream,
          tags: idx >= 0 ? stream.tags.filter((_, i) => i !== idx) : stream.tags,
        };
      }
      if (idx >= 0) {
        const nextTags = [...stream.tags];
        nextTags[idx] = { key: nextTags[idx].key, value };
        return { ...stream, tags: nextTags };
      }
      return { ...stream, tags: [...stream.tags, { key, value }] };
    });
  };

  const toggleDisposition = (streamIndex: number, flag: string) => {
    updateStream(streamIndex, (stream) => {
      const has = stream.dispositions.includes(flag);
      const next = has
        ? stream.dispositions.filter((d) => d !== flag)
        : [...stream.dispositions, flag];
      return { ...stream, dispositions: next };
    });
  };

  const addStreamTag = (streamIndex: number) => {
    updateStream(streamIndex, (stream) => ({
      ...stream,
      tags: [...stream.tags, { key: "", value: "" }],
    }));
  };

  const updateStreamTag = (
    streamIndex: number,
    tagIndex: number,
    patch: Partial<MetadataEntry>,
  ) => {
    updateStream(streamIndex, (stream) => {
      const nextTags = [...stream.tags];
      nextTags[tagIndex] = { ...nextTags[tagIndex], ...patch };
      return { ...stream, tags: nextTags };
    });
  };

  const removeStreamTag = (streamIndex: number, tagIndex: number) => {
    updateStream(streamIndex, (stream) => ({
      ...stream,
      tags: stream.tags.filter((_, i) => i !== tagIndex),
    }));
  };

  if (editableStreams.length === 0) {
    return (
      <div className={styles.emptyState}>
        {t("tools.metadataUi.streams.empty")}
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2 className={styles.sectionTitle}>
          {t("tools.metadataUi.streams.title")}
        </h2>
        <p className={styles.sectionSub}>
          {t("tools.metadataUi.streams.subtitle")}
        </p>
      </div>

      <div className={styles.streamList}>
        {editableStreams.map((stream) => {
          const extraTags = stream.tags
            .map((entry, tagIndex) => ({ entry, tagIndex }))
            .filter(
              ({ entry }) => !QUICK_STREAM_KEYS.has(entry.key.toLowerCase()),
            );

          return (
            <div key={stream.index} className={styles.streamCard}>
              <div className={styles.streamHeader}>
                <div className={styles.streamTitleGroup}>
                  <span className={styles.streamBadge}>
                    <StreamIcon type={stream.codecType} />
                    <span>
                      {t("tools.metadataUi.streams.badge", {
                        index: stream.index,
                        codecType: stream.codecType,
                      })}
                    </span>
                  </span>
                  <span className={styles.streamSummary}>{stream.summary}</span>
                </div>
              </div>

              <div className={styles.quickGrid}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>
                    {t("tools.metadataUi.streams.trackTitle")}
                  </span>
                  <input
                    type="text"
                    className={styles.input}
                    placeholder={t(
                      "tools.metadataUi.streams.trackTitlePlaceholder",
                    )}
                    value={getTag(stream.tags, "title")}
                    onChange={(e) =>
                      setQuickTag(stream.index, "title", e.target.value)
                    }
                    disabled={disabled}
                  />
                </label>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>
                    {t("tools.metadataUi.streams.language")}
                  </span>
                  <input
                    type="text"
                    className={`${styles.input} ${styles.monoInput}`}
                    placeholder={t(
                      "tools.metadataUi.streams.languagePlaceholder",
                    )}
                    value={getTag(stream.tags, "language")}
                    onChange={(e) =>
                      setQuickTag(stream.index, "language", e.target.value)
                    }
                    disabled={disabled}
                  />
                </label>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>
                    {t("tools.metadataUi.streams.handler")}
                  </span>
                  <input
                    type="text"
                    className={styles.input}
                    placeholder={t("tools.metadataUi.streams.handlerPlaceholder")}
                    value={getTag(stream.tags, "handler_name")}
                    onChange={(e) =>
                      setQuickTag(stream.index, "handler_name", e.target.value)
                    }
                    disabled={disabled}
                  />
                </label>
              </div>

              <div className={styles.dispositionsBlock}>
                <span className={styles.fieldLabel}>
                  {t("tools.metadataUi.streams.dispositions")}
                </span>
                <div className={styles.chipRow}>
                  {DISPOSITION_FLAGS.map((flag) => {
                    const active = stream.dispositions.includes(flag);
                    return (
                      <button
                        key={flag}
                        type="button"
                        className={`${styles.chip} ${active ? styles.chipActive : ""}`}
                        onClick={() => toggleDisposition(stream.index, flag)}
                        disabled={disabled}
                        aria-pressed={active}
                      >
                        {t(`tools.metadataUi.streams.disposition.${flag}`)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={styles.extraTagsBlock}>
                <div className={styles.extraHeader}>
                  <span className={styles.fieldLabel}>
                    {t("tools.metadataUi.streams.extraTags", {
                      count: extraTags.length,
                    })}
                  </span>
                  <button
                    type="button"
                    className={styles.smallAddBtn}
                    onClick={() => addStreamTag(stream.index)}
                    disabled={disabled}
                  >
                    <Plus size={13} />
                    <span>{t("tools.metadataUi.streams.addTag")}</span>
                  </button>
                </div>

                {extraTags.length > 0 && (
                  <div className={styles.kvList}>
                    {extraTags.map(({ entry, tagIndex }) => (
                      <div key={tagIndex} className={styles.kvRow}>
                        <input
                          type="text"
                          className={`${styles.input} ${styles.monoInput}`}
                          placeholder={t(
                            "tools.metadataUi.streams.keyPlaceholder",
                          )}
                          value={entry.key}
                          onChange={(e) =>
                            updateStreamTag(stream.index, tagIndex, {
                              key: e.target.value,
                            })
                          }
                          disabled={disabled}
                          aria-label={t("tools.metadataUi.streams.ariaKey")}
                        />
                        <input
                          type="text"
                          className={styles.input}
                          placeholder={t(
                            "tools.metadataUi.streams.valuePlaceholder",
                          )}
                          value={entry.value}
                          onChange={(e) =>
                            updateStreamTag(stream.index, tagIndex, {
                              value: e.target.value,
                            })
                          }
                          disabled={disabled}
                          aria-label={t("tools.metadataUi.streams.ariaValue")}
                        />
                        <button
                          type="button"
                          className={styles.iconBtn}
                          onClick={() => removeStreamTag(stream.index, tagIndex)}
                          disabled={disabled}
                          title={t("tools.metadataUi.streams.removeTag")}
                          aria-label={t("tools.metadataUi.streams.removeTag")}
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
        })}
      </div>
    </div>
  );
}
