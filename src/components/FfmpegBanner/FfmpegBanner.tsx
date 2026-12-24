import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert } from "@ui/Alert/Alert";
import type { FfmpegStatus } from "../../lib/ffmpeg";

interface FfmpegBannerProps {
  ffmpegStatus: FfmpegStatus | null;
}

export function FfmpegBanner({ ffmpegStatus }: FfmpegBannerProps) {
  const { t } = useTranslation();

  if (!ffmpegStatus || ffmpegStatus.available) return null;

  return (
    <Alert variant="warning" icon={<AlertTriangle size={16} />}>
      <strong>{t("ffmpegBanner.title")}</strong> {t("ffmpegBanner.body")}
    </Alert>
  );
}
