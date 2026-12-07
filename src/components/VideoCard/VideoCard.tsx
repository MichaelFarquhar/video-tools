import type { ReactNode } from "react";
import { Film } from "lucide-react";
import { type VideoInfo, formatBytes, formatDuration } from "../../lib/ffmpeg";
import styles from "./VideoCard.module.css";

interface VideoCardProps {
  info: VideoInfo;
  leading?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function VideoCard({
  info,
  leading,
  actions,
  className = "",
}: VideoCardProps) {
  const resolution =
    info.width && info.height ? `${info.width}×${info.height}` : null;
  const codecs = [info.videoCodec, info.audioCodec]
    .filter(Boolean)
    .map((c) => c!.toUpperCase())
    .join(" / ");
  const fpsLabel =
    info.fps !== null && Number.isFinite(info.fps)
      ? `${Number.isInteger(info.fps) ? info.fps : info.fps.toFixed(2)} fps`
      : null;

  return (
    <div className={`${styles.clipRow} ${className}`.trim()}>
      {leading}

      <div className={styles.thumb}>
        {info.thumbnailDataUrl ? (
          <img
            src={info.thumbnailDataUrl}
            alt={info.fileName}
            draggable={false}
          />
        ) : (
          <Film size={16} className={styles.thumbFallback} />
        )}
      </div>

      <div className={styles.main}>
        <div className={styles.name} title={info.path}>
          {info.fileName}
        </div>
        <div className={styles.meta}>
          <span className={styles.tag}>
            {info.extension.toUpperCase() || "?"}
          </span>
          {codecs && <span>{codecs}</span>}
          {resolution && <span>{resolution}</span>}
          {fpsLabel && <span>{fpsLabel}</span>}
          {info.durationSecs !== null && (
            <span>{formatDuration(info.durationSecs)}</span>
          )}
          <span>{formatBytes(info.sizeBytes)}</span>
        </div>
      </div>

      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
