import { isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Image as ImageIcon, RotateCcw, Trash2, Upload } from "lucide-react";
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
  const handlePickImage = async () => {
    if (!isTauri()) {
      onError("Run via `pnpm tauri dev` to pick a cover art image.");
      return;
    }
    const selected = await open({
      title: "Select cover art image",
      multiple: false,
      filters: [
        { name: "Images", extensions: ["jpg", "jpeg", "png", "webp"] },
      ],
    });
    if (!selected || Array.isArray(selected)) return;

    try {
      const preview = await readImagePreview(selected);
      onChange({ type: "replace", imagePath: selected }, preview);
    } catch (err) {
      onError(String(err));
    }
  };

  const activePreviewUrl =
    action.type === "replace"
      ? replacementPreviewUrl
      : action.type === "keep"
        ? (existingCover?.dataUrl ?? null)
        : null;

  const statusText =
    action.type === "replace"
      ? `Will embed: ${action.imagePath}`
      : action.type === "remove"
        ? "Existing cover art will be removed on save."
        : existingCover
          ? `Embedded cover art${existingCover.width && existingCover.height ? ` (${existingCover.width}×${existingCover.height})` : ""}${existingCover.codecName ? ` · ${existingCover.codecName.toUpperCase()}` : ""}`
          : "No embedded cover art in this file.";

  const canRemove =
    action.type === "replace" ||
    (action.type === "keep" && existingCover !== null);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2 className={styles.sectionTitle}>Cover Art &amp; Embedded Poster</h2>
        <p className={styles.sectionSub}>
          Attach, replace, or remove the embedded thumbnail image (supported by
          MP4, M4V, MOV, and MKV containers).
        </p>
      </div>

      <div className={styles.layout}>
        <div className={styles.previewBox}>
          {activePreviewUrl ? (
            <img
              src={activePreviewUrl}
              alt="Cover art preview"
              className={styles.previewImg}
            />
          ) : (
            <div className={styles.previewEmpty}>
              <ImageIcon size={24} />
              <span>
                {action.type === "remove" ? "Cover removed" : "No cover art"}
              </span>
            </div>
          )}
        </div>

        <div className={styles.details}>
          <div className={styles.statusCard}>
            <span className={styles.statusLabel}>Status</span>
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
                  ? "Replace Image"
                  : "Attach Image"}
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
                <span>Remove Cover</span>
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
                <span>Revert</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
