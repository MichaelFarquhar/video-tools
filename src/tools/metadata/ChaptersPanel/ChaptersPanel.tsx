import { ArrowUpDown, Eraser, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@ui/Button/Button";
import { Card } from "@ui/Card/Card";
import { IconButton } from "@ui/IconButton/IconButton";
import { Input } from "@ui/Input/Input";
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
  const { t } = useTranslation();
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
        title: t("tools.metadataUi.chapters.defaultTitle", {
          n: chapters.length + 1,
        }),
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
          <h2 className={styles.sectionTitle}>
            {t("tools.metadataUi.chapters.title")}
          </h2>
          <p className={styles.sectionSub}>
            {t("tools.metadataUi.chapters.subtitle")}
            {maxDuration !== null
              ? ` ${t("tools.metadataUi.chapters.sourceDuration", {
                  ts: formatTimestamp(maxDuration),
                })}`
              : ""}
          </p>
        </div>

        <div className={styles.actions}>
          {chapters.length > 1 && (
            <Button
              variant="secondary"
              size="sm"
              icon={<ArrowUpDown size={14} />}
              onClick={handleSort}
              disabled={disabled}
              title={t("tools.metadataUi.chapters.sortTitle")}
            >
              <span>{t("tools.metadataUi.chapters.sort")}</span>
            </Button>
          )}
          {chapters.length > 0 && (
            <Button
              variant="ghostDanger"
              size="sm"
              icon={<Eraser size={14} />}
              onClick={handleClear}
              disabled={disabled}
              title={t("tools.metadataUi.chapters.clearAllTitle")}
            >
              <span>{t("tools.metadataUi.chapters.clearAll")}</span>
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus size={14} />}
            onClick={handleAddChapter}
            disabled={disabled}
          >
            <span>{t("tools.metadataUi.chapters.add")}</span>
          </Button>
        </div>
      </div>

      {chapters.length === 0 ? (
        <Card variant="dashed" padding="md" className={styles.emptyState}>
          {t("tools.metadataUi.chapters.empty")}
        </Card>
      ) : (
        <div className={styles.list}>
          <div className={styles.listHeader}>
            <span>{t("tools.metadataUi.chapters.colIndex")}</span>
            <span>{t("tools.metadataUi.chapters.colTitle")}</span>
            <span>{t("tools.metadataUi.chapters.colStart")}</span>
            <span>{t("tools.metadataUi.chapters.colEnd")}</span>
            <span />
          </div>

          {chapters.map((chapter, index) => (
            <div key={`${chapter.id}-${index}`} className={styles.row}>
              <span className={styles.index}>{index + 1}</span>

              <Input
                type="text"
                placeholder={t("tools.metadataUi.chapters.placeholderTitle")}
                value={chapter.title}
                onChange={(e) =>
                  handleUpdate(index, { title: e.target.value })
                }
                disabled={disabled}
                aria-label={t("tools.metadataUi.chapters.ariaTitle", {
                  n: index + 1,
                })}
              />

              <div className={styles.timeField}>
                <Input
                  type="number"
                  mono
                  min={0}
                  max={maxDuration ?? undefined}
                  step={0.5}
                  value={chapter.startSecs}
                  onChange={(e) => {
                    const v = e.currentTarget.valueAsNumber;
                    if (Number.isFinite(v) && v >= 0) {
                      handleUpdate(index, {
                        startSecs: v,
                        endSecs: Math.max(v, chapter.endSecs),
                      });
                    }
                  }}
                  disabled={disabled}
                  aria-label={t("tools.metadataUi.chapters.ariaStart", {
                    n: index + 1,
                  })}
                />
                <span className={styles.timeHint}>
                  {formatTimestamp(chapter.startSecs)}
                </span>
              </div>

              <div className={styles.timeField}>
                <Input
                  type="number"
                  mono
                  min={chapter.startSecs}
                  max={maxDuration ?? undefined}
                  step={0.5}
                  value={chapter.endSecs}
                  onChange={(e) => {
                    const v = e.currentTarget.valueAsNumber;
                    if (Number.isFinite(v) && v >= 0) {
                      handleUpdate(index, { endSecs: v });
                    }
                  }}
                  disabled={disabled}
                  aria-label={t("tools.metadataUi.chapters.ariaEnd", {
                    n: index + 1,
                  })}
                />
                <span className={styles.timeHint}>
                  {formatTimestamp(chapter.endSecs)}
                </span>
              </div>

              <IconButton
                variant="danger"
                onClick={() => handleRemove(index)}
                disabled={disabled}
                title={t("tools.metadataUi.chapters.deleteTitle")}
                aria-label={t("tools.metadataUi.chapters.ariaDelete", {
                  n: index + 1,
                })}
              >
                <Trash2 size={14} />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
