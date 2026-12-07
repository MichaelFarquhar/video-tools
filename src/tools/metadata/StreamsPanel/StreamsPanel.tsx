import {
  Database,
  Film,
  Plus,
  Subtitles,
  Trash2,
  Volume2,
} from "lucide-react";
import type { MetadataEntry, StreamMetadata } from "../../../lib/ffmpeg";
import styles from "./StreamsPanel.module.css";

const DISPOSITION_OPTIONS: { flag: string; label: string }[] = [
  { flag: "default", label: "Default" },
  { flag: "forced", label: "Forced" },
  { flag: "comment", label: "Commentary" },
  { flag: "hearing_impaired", label: "Hearing Impaired" },
  { flag: "visual_impaired", label: "Visual Impaired" },
  { flag: "dub", label: "Dub" },
  { flag: "original", label: "Original" },
  { flag: "lyrics", label: "Lyrics" },
  { flag: "karaoke", label: "Karaoke" },
  { flag: "clean_effects", label: "Clean Effects" },
];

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
      tags.find((t) => t.key.toLowerCase() === key.toLowerCase())?.value ?? ""
    );
  };

  const setQuickTag = (streamIndex: number, key: string, value: string) => {
    updateStream(streamIndex, (stream) => {
      const idx = stream.tags.findIndex(
        (t) => t.key.toLowerCase() === key.toLowerCase(),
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
        No editable video, audio, or subtitle streams were detected in this
        file.
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2 className={styles.sectionTitle}>Stream Metadata &amp; Dispositions</h2>
        <p className={styles.sectionSub}>
          Edit track titles, ISO 639-2 language codes (e.g. <code>eng</code>,{" "}
          <code>jpn</code>), playback dispositions, and custom stream tags.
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
                      #{stream.index} {stream.codecType}
                    </span>
                  </span>
                  <span className={styles.streamSummary}>{stream.summary}</span>
                </div>
              </div>

              <div className={styles.quickGrid}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Track Title</span>
                  <input
                    type="text"
                    className={styles.input}
                    placeholder="e.g. English 5.1, Director Commentary"
                    value={getTag(stream.tags, "title")}
                    onChange={(e) =>
                      setQuickTag(stream.index, "title", e.target.value)
                    }
                    disabled={disabled}
                  />
                </label>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Language</span>
                  <input
                    type="text"
                    className={`${styles.input} ${styles.monoInput}`}
                    placeholder="eng / und"
                    value={getTag(stream.tags, "language")}
                    onChange={(e) =>
                      setQuickTag(stream.index, "language", e.target.value)
                    }
                    disabled={disabled}
                  />
                </label>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Handler Name</span>
                  <input
                    type="text"
                    className={styles.input}
                    placeholder="VideoHandler / SoundHandler"
                    value={getTag(stream.tags, "handler_name")}
                    onChange={(e) =>
                      setQuickTag(stream.index, "handler_name", e.target.value)
                    }
                    disabled={disabled}
                  />
                </label>
              </div>

              <div className={styles.dispositionsBlock}>
                <span className={styles.fieldLabel}>Dispositions</span>
                <div className={styles.chipRow}>
                  {DISPOSITION_OPTIONS.map((opt) => {
                    const active = stream.dispositions.includes(opt.flag);
                    return (
                      <button
                        key={opt.flag}
                        type="button"
                        className={`${styles.chip} ${active ? styles.chipActive : ""}`}
                        onClick={() => toggleDisposition(stream.index, opt.flag)}
                        disabled={disabled}
                        aria-pressed={active}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={styles.extraTagsBlock}>
                <div className={styles.extraHeader}>
                  <span className={styles.fieldLabel}>
                    Additional Stream Tags ({extraTags.length})
                  </span>
                  <button
                    type="button"
                    className={styles.smallAddBtn}
                    onClick={() => addStreamTag(stream.index)}
                    disabled={disabled}
                  >
                    <Plus size={13} />
                    <span>Add Tag</span>
                  </button>
                </div>

                {extraTags.length > 0 && (
                  <div className={styles.kvList}>
                    {extraTags.map(({ entry, tagIndex }) => (
                      <div key={tagIndex} className={styles.kvRow}>
                        <input
                          type="text"
                          className={`${styles.input} ${styles.monoInput}`}
                          placeholder="tag_key"
                          value={entry.key}
                          onChange={(e) =>
                            updateStreamTag(stream.index, tagIndex, {
                              key: e.target.value,
                            })
                          }
                          disabled={disabled}
                          aria-label="Stream tag key"
                        />
                        <input
                          type="text"
                          className={styles.input}
                          placeholder="Value"
                          value={entry.value}
                          onChange={(e) =>
                            updateStreamTag(stream.index, tagIndex, {
                              value: e.target.value,
                            })
                          }
                          disabled={disabled}
                          aria-label="Stream tag value"
                        />
                        <button
                          type="button"
                          className={styles.iconBtn}
                          onClick={() => removeStreamTag(stream.index, tagIndex)}
                          disabled={disabled}
                          title="Remove stream tag"
                          aria-label="Remove stream tag"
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
