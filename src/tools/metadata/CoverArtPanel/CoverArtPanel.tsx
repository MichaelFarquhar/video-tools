import { isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Image as ImageIcon, RotateCcw, Trash2, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { translateBackendError } from "../../../i18n/messages";
import {
  type CoverArtAction,
  type CoverArtInfo,
  readImagePreview,
} from "../../../lib/ffmpeg";
import styles from "./CoverArtPanel.module.css";

interface CoverArtPanelProps {
  existingCover: CoverArtInfo | null;
  action: CoverArtAction;
  replacementPreviewUrl: string | null;
  disabled?: boolean;
  onChange: (
    nextAction: CoverArtAction,
    previewUrl: string | null,
  ) => void;
  onError: (message: string) => void;
}

export function CoverArtPanel({
  existingCover,
  action,
  replacementPreviewUrl,
  disabled = false,
  onChange,
  onError,
}: CoverArtPanelProps) {
  const { t } = useTranslation();

  const handlePickImage = async () => {
    if (!isTauri()) {
      onError(t("tools.metadataUi.cover.tauriRequired"));
      return;
    }
    const selected = await open({
      title: t("tools.metadataUi.cover.dialogSelect"),
      multiple: false,
      filters: [
        {
          name: t("common.dialogFilter.images"),
          extensions: ["jpg", "jpeg", "png", "webp"],
        },
      ],
    });
    if (!selected || Array.isArray(selected)) return;

    try {
      const preview = await readImagePreview(selected);
      onChange({ type: "replace", imagePath: selected }, preview);
    } catch (err) {
      onError(translateBackendError(t, err));
    }
  };

  const activePreviewUrl =
    action.type === "replace"
      ? replacementPreviewUrl
      : action.type === "keep"
        ? (existingCover?.dataUrl ?? null)
        : null;

  const describeExistingCover = (cover: CoverArtInfo): string => {
    const base =
      cover.width && cover.height
        ? t("tools.metadataUi.cover.statusKeepDims", {
            w: cover.width,
            h: cover.height,
          })
        : t("tools.metadataUi.cover.statusKeep");
    return cover.codecName
      ? `${base} ${t("tools.metadataUi.cover.statusCodec", {
          codec: cover.codecName.toUpperCase(),
        })}`
      : base;
  };

  const statusText =
    action.type === "replace"
      ? t("tools.metadataUi.cover.statusReplace", { path: action.imagePath })
      : action.type === "remove"
        ? t("tools.metadataUi.cover.statusRemove")
        : existingCover
          ? describeExistingCover(existingCover)
          : t("tools.metadataUi.cover.statusNone");

  const canRemove =
    action.type === "replace" ||
    (action.type === "keep" && existingCover !== null);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2 className={styles.sectionTitle}>
          {t("tools.metadataUi.cover.title")}
        </h2>
        <p className={styles.sectionSub}>
          {t("tools.metadataUi.cover.subtitle")}
        </p>
      </div>

      <div className={styles.layout}>
        <div className={styles.previewBox}>
          {activePreviewUrl ? (
            <img
              src={activePreviewUrl}
              alt={t("tools.metadataUi.cover.previewAlt")}
              className={styles.previewImg}
            />
          ) : (
            <div className={styles.previewEmpty}>
              <ImageIcon size={24} />
              <span>
                {action.type === "remove"
                  ? t("tools.metadataUi.cover.emptyRemoved")
                  : t("tools.metadataUi.cover.emptyNone")}
              </span>
            </div>
          )}
        </div>

        <div className={styles.details}>
          <div className={styles.statusCard}>
            <span className={styles.statusLabel}>
              {t("tools.metadataUi.cover.statusLabel")}
            </span>
            <p className={styles.statusText}>{statusText}</p>
          </div>

          <div className={styles.btnRow}>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => void handlePickImage()}
              disabled={disabled}
            >
              <Upload size={14} />
              <span>
                {existingCover || action.type === "replace"
                  ? t("tools.metadataUi.cover.replace")
                  : t("tools.metadataUi.cover.attach")}
              </span>
            </button>

            {canRemove && (
              <button
                type="button"
                className={styles.dangerBtn}
                onClick={() => onChange({ type: "remove" }, null)}
                disabled={disabled}
              >
                <Trash2 size={14} />
                <span>{t("tools.metadataUi.cover.remove")}</span>
              </button>
            )}

            {action.type !== "keep" && (
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => onChange({ type: "keep" }, null)}
                disabled={disabled}
              >
                <RotateCcw size={14} />
                <span>{t("tools.metadataUi.cover.revert")}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
