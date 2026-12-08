import { AlertTriangle } from "lucide-react";
import type { FfmpegStatus } from "../../lib/ffmpeg";
import styles from "./FfmpegBanner.module.css";

interface FfmpegBannerProps {
  ffmpegStatus: FfmpegStatus | null;
}

export function FfmpegBanner({ ffmpegStatus }: FfmpegBannerProps) {
  if (!ffmpegStatus || ffmpegStatus.available) return null;

  return (
    <div className={styles.banner}>
      <AlertTriangle size={16} className={styles.icon} />
      <div>
        <strong>FFmpeg not detected.</strong> Install FFmpeg (including{" "}
        <code>ffprobe</code>) on PATH or configure a custom path in Settings to
        process videos.
      </div>
    </div>
  );
}
