import { RefreshCw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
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
      <button
        type="button"
        className={`${styles.btn} ${styles.btnSecondary}`}
        onClick={onChangeVideo}
        disabled={disabled}
      >
        <RefreshCw size={15} />
        <span>{t("common.changeVideo")}</span>
      </button>
      <button
        type="button"
        className={`${styles.btn} ${styles.btnGhost}`}
        onClick={onClear}
        disabled={disabled}
      >
        <Trash2 size={15} />
        <span>{t("common.clear")}</span>
      </button>
    </div>
  );
}
