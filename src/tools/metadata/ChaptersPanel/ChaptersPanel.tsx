import { ArrowUpDown, Eraser, Plus, Trash2 } from "lucide-react";
import { type ChapterMetadata, formatTimestamp } from "../../../lib/ffmpeg";
import styles from "./ChaptersPanel.module.css";

interface ChaptersPanelProps {
  chapters: ChapterMetadata[];
  durationSecs: number | null;
  disabled?: boolean;
  onChange: (nextChapters: ChapterMetadata[]) => void;
}

export function ChaptersPanel({
  chapters,
  durationSecs,
  disabled = false,
  onChange,
}: ChaptersPanelProps) {
  const maxDuration =
    durationSecs && Number.isFinite(durationSecs) && durationSecs > 0
      ? Number(durationSecs.toFixed(1))
      : null;

  const handleAddChapter = () => {
    const lastEnd =
      chapters.length > 0
        ? Math.max(...chapters.map((c) => c.endSecs))
        : 0;
    const startSecs = Number(lastEnd.toFixed(1));
    const defaultEnd =
      maxDuration !== null
        ? Math.min(maxDuration, Number((startSecs + 30).toFixed(1)))
        : Number((startSecs + 30).toFixed(1));
    const endSecs = Math.max(startSecs, defaultEnd);
    const nextId =
      chapters.length > 0 ? Math.max(...chapters.map((c) => c.id)) + 1 : 0;

    onChange([
      ...chapters,
      {
        id: nextId,
        startSecs,
        endSecs,
        title: `Chapter ${chapters.length + 1}`,
        tags: [],
      },
    ]);
  };

  const handleUpdate = (
    index: number,
    patch: Partial<ChapterMetadata>,
  ) => {
    const next = [...chapters];
    next[index] = { ...next[index], ...patch };
    onChange(next);
  };

  const handleRemove = (index: number) => {
    onChange(chapters.filter((_, i) => i !== index));
  };

  const handleSort = () => {
    const sorted = [...chapters].sort((a, b) => a.startSecs - b.startSecs);
    onChange(sorted);
  };

  const handleClear = () => {
    onChange([]);
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.sectionTitle}>Chapters</h2>
          <p className={styles.sectionSub}>
            Define named chapter markers embedded in the video container.
            {maxDuration !== null
              ? ` Source duration: ${formatTimestamp(maxDuration)}.`
              : ""}
          </p>
        </div>

        <div className={styles.actions}>
          {chapters.length > 1 && (
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={handleSort}
              disabled={disabled}
              title="Sort chapters by start time"
            >
              <ArrowUpDown size={14} />
              <span>Sort</span>
            </button>
          )}
          {chapters.length > 0 && (
            <button
              type="button"
              className={styles.ghostDangerBtn}
              onClick={handleClear}
              disabled={disabled}
              title="Remove all chapters"
            >
              <Eraser size={14} />
              <span>Clear All</span>
            </button>
          )}
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={handleAddChapter}
            disabled={disabled}
          >
            <Plus size={14} />
            <span>Add Chapter</span>
          </button>
        </div>
      </div>

      {chapters.length === 0 ? (
        <div className={styles.emptyState}>
          No chapters in this video. Click &ldquo;Add Chapter&rdquo; to create
          chapter markers.
        </div>
      ) : (
        <div className={styles.list}>
          <div className={styles.listHeader}>
            <span>#</span>
            <span>Title</span>
            <span>Start (sec)</span>
            <span>End (sec)</span>
            <span />
          </div>

          {chapters.map((chapter, index) => (
            <div key={`${chapter.id}-${index}`} className={styles.row}>
              <span className={styles.index}>{index + 1}</span>

              <input
                type="text"
                className={styles.input}
                placeholder="Chapter title"
                value={chapter.title}
                onChange={(e) =>
                  handleUpdate(index, { title: e.target.value })
                }
                disabled={disabled}
                aria-label={`Chapter ${index + 1} title`}
              />

              <div className={styles.timeField}>
                <input
                  type="number"
                  className={`${styles.input} ${styles.numInput}`}
                  min={0}
                  max={maxDuration ?? undefined}
                  step={0.5}
                  value={chapter.startSecs}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 0) {
                      handleUpdate(index, {
                        startSecs: v,
                        endSecs: Math.max(v, chapter.endSecs),
                      });
                    }
                  }}
                  disabled={disabled}
                  aria-label={`Chapter ${index + 1} start seconds`}
                />
                <span className={styles.timeHint}>
                  {formatTimestamp(chapter.startSecs)}
                </span>
              </div>

              <div className={styles.timeField}>
                <input
                  type="number"
                  className={`${styles.input} ${styles.numInput}`}
                  min={chapter.startSecs}
                  max={maxDuration ?? undefined}
                  step={0.5}
                  value={chapter.endSecs}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 0) {
                      handleUpdate(index, { endSecs: v });
                    }
                  }}
                  disabled={disabled}
                  aria-label={`Chapter ${index + 1} end seconds`}
                />
                <span className={styles.timeHint}>
                  {formatTimestamp(chapter.endSecs)}
                </span>
              </div>

              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => handleRemove(index)}
                disabled={disabled}
                title="Delete chapter"
                aria-label={`Delete chapter ${index + 1}`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
