import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { Loader2, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n/i18n";
import { VIDEO_EXTENSIONS, isVideoPath } from "../../lib/ffmpeg";
import styles from "./VideoDropzone.module.css";

interface VideoDropzoneProps {
  multiple?: boolean;
  compact?: boolean;
  disabled?: boolean;
  isProbing?: boolean;
  dialogTitle?: string;
  title?: string;
  activeTitle?: string;
  subtitle?: string;
  onFilesSelected: (paths: string[]) => void | Promise<void>;
  onError?: (message: string) => void;
}

export function VideoDropzone({
  multiple = true,
  compact = false,
  disabled = false,
  isProbing = false,
  dialogTitle,
  title,
  activeTitle,
  subtitle,
  onFilesSelected,
  onError,
}: VideoDropzoneProps) {
  const { t } = useTranslation();
  const [isFileHovering, setIsFileHovering] = useState(false);
  const [isResolving, setIsResolving] = useState(false);

  const busy = disabled || isProbing || isResolving;

  const handlePaths = useCallback(
    async (rawPaths: string[]) => {
      if (busy) return;
      const valid = rawPaths.filter(isVideoPath);
      if (valid.length === 0) {
        if (rawPaths.length > 0) {
          onError?.(t("errors.unsupportedVideoDrop"));
        }
        return;
      }
      setIsResolving(true);
      try {
        await onFilesSelected(multiple ? valid : [valid[0]]);
      } finally {
        setIsResolving(false);
      }
    },
    [busy, multiple, onError, onFilesSelected, t],
  );

  // Listen to native OS file drag-and-drop via Tauri webview
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let active = true;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!active || busy) return;
        const { type } = event.payload;
        if (type === "enter" || type === "over") {
          setIsFileHovering(true);
        } else if (type === "leave") {
          setIsFileHovering(false);
        } else if (type === "drop") {
          setIsFileHovering(false);
          void handlePaths(event.payload.paths);
        }
      })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [busy, handlePaths]);

  const handleBrowse = useCallback(async () => {
    if (busy) return;
    if (!isTauri()) {
      onError?.(t("errors.tauriRequired"));
      return;
    }
    const selected = await open({
      title:
        dialogTitle ??
        (multiple ? t("dropzone.dialogMulti") : t("dropzone.dialogSingle")),
      multiple,
      filters: [
        {
          name: t("common.dialogFilter.videoFiles"),
          extensions: [...VIDEO_EXTENSIONS],
        },
      ],
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    await handlePaths(paths);
  }, [busy, dialogTitle, handlePaths, multiple, onError, t]);

  const clickable = !compact && !busy;
  const showLoading = isProbing || isResolving;
  const resolvedTitle = showLoading
    ? t("dropzone.probing")
    : isFileHovering
      ? (activeTitle ??
        (multiple ? t("dropzone.activeMulti") : t("dropzone.activeSingle")))
      : (title ??
        (multiple ? t("dropzone.titleMulti") : t("dropzone.titleSingle")));

  return (
    <div
      className={`${styles.dropzone} ${isFileHovering && !showLoading ? styles.active : ""} ${compact ? styles.compact : ""} ${busy ? styles.disabled : ""} ${showLoading ? styles.loading : ""}`}
      onClick={clickable ? () => void handleBrowse() : undefined}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-busy={showLoading || undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                void handleBrowse();
              }
            }
          : undefined
      }
    >
      <div className={styles.icon}>
        {showLoading ? (
          <Loader2 size={compact ? 16 : 22} className={styles.spin} />
        ) : (
          <Upload size={compact ? 16 : 22} />
        )}
      </div>
      <div>
        <div className={styles.title}>{resolvedTitle}</div>
        {!showLoading && (
          <div className={styles.sub}>{subtitle ?? t("dropzone.subtitle")}</div>
        )}
      </div>
    </div>
  );
}

export async function pickVideoFiles(options: {
  multiple?: boolean;
  title?: string;
}): Promise<string[] | null> {
  if (!isTauri()) return null;
  const selected = await open({
    title:
      options.title ??
      (options.multiple
        ? i18n.t("dropzone.dialogMulti")
        : i18n.t("dropzone.dialogSingle")),
    multiple: options.multiple ?? false,
    filters: [
      {
        name: i18n.t("common.dialogFilter.videoFiles"),
        extensions: [...VIDEO_EXTENSIONS],
      },
    ],
  });
  if (!selected) return null;
  return Array.isArray(selected) ? selected : [selected];
}
