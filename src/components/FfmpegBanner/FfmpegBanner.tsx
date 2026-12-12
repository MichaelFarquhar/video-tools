import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FfmpegStatus } from "../../lib/ffmpeg";
import styles from "./FfmpegBanner.module.css";

interface FfmpegBannerProps {
  ffmpegStatus: FfmpegStatus | null;
}

export function FfmpegBanner({ ffmpegStatus }: FfmpegBannerProps) {
  const { t } = useTranslation();

  if (!ffmpegStatus || ffmpegStatus.available) return null;

  return (
    <div className={styles.banner}>
      <AlertTriangle size={16} className={styles.icon} />
      <div>
        <strong>{t("ffmpegBanner.title")}</strong> {t("ffmpegBanner.body")}
      </div>
    </div>
  );
}
