import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { Loader2, Upload } from "lucide-react";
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
  subtitle = "MP4, MKV, MOV, WebM, AVI, TS and more",
  onFilesSelected,
  onError,
}: VideoDropzoneProps) {
  const [isFileHovering, setIsFileHovering] = useState(false);

  const handlePaths = useCallback(
    async (rawPaths: string[]) => {
      if (disabled) return;
      const valid = rawPaths.filter(isVideoPath);
      if (valid.length === 0) {
        if (rawPaths.length > 0) {
          onError?.("Only supported video files can be added.");
        }
        return;
      }
      await onFilesSelected(multiple ? valid : [valid[0]]);
    },
    [disabled, multiple, onError, onFilesSelected],
  );

  // Listen to native OS file drag-and-drop via Tauri webview
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let active = true;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!active || disabled) return;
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
  }, [disabled, handlePaths]);

  const handleBrowse = useCallback(async () => {
    if (disabled) return;
    if (!isTauri()) {
      onError?.("Run via `pnpm tauri dev` to access local files and FFmpeg.");
      return;
    }
    const selected = await open({
      title:
        dialogTitle ?? (multiple ? "Select video files" : "Select a video file"),
      multiple,
      filters: [{ name: "Video Files", extensions: [...VIDEO_EXTENSIONS] }],
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    await handlePaths(paths);
  }, [dialogTitle, disabled, handlePaths, multiple, onError]);

  const clickable = !compact && !disabled;
  const resolvedTitle = isFileHovering
    ? (activeTitle ?? (multiple ? "Drop videos to add" : "Drop video to load"))
    : (title ??
      (multiple
        ? "Drag & drop video files here, or click to browse"
        : "Drag & drop a video file here, or click to browse"));

  return (
    <div
      className={`${styles.dropzone} ${isFileHovering ? styles.active : ""} ${compact ? styles.compact : ""} ${disabled ? styles.disabled : ""}`}
      onClick={clickable ? () => void handleBrowse() : undefined}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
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
        {isProbing ? (
          <Loader2 size={compact ? 16 : 22} className={styles.spin} />
        ) : (
          <Upload size={compact ? 16 : 22} />
        )}
      </div>
      <div>
        <div className={styles.title}>{resolvedTitle}</div>
        <div className={styles.sub}>
          {isProbing ? "Inspecting video streams..." : subtitle}
        </div>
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
      (options.multiple ? "Select video files" : "Select a video file"),
    multiple: options.multiple ?? false,
    filters: [{ name: "Video Files", extensions: [...VIDEO_EXTENSIONS] }],
  });
  if (!selected) return null;
  return Array.isArray(selected) ? selected : [selected];
}
