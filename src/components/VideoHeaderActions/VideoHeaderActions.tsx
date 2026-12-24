import { RefreshCw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@ui/Button/Button";
import styles from "./VideoHeaderActions.module.css";

interface VideoHeaderActionsProps {
  onChangeVideo: () => void;
  onClear: () => void;
  disabled?: boolean;
}

export function VideoHeaderActions({
  onChangeVideo,
  onClear,
  disabled = false,
}: VideoHeaderActionsProps) {
  const { t } = useTranslation();

  return (
    <div className={styles.headerActions}>
      <Button
        variant="secondary"
        icon={<RefreshCw size={15} />}
        onClick={onChangeVideo}
        disabled={disabled}
      >
        <span>{t("common.changeVideo")}</span>
      </Button>
      <Button
        variant="ghost"
        icon={<Trash2 size={15} />}
        onClick={onClear}
        disabled={disabled}
      >
        <span>{t("common.clear")}</span>
      </Button>
    </div>
  );
}
