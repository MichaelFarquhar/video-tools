import { FilePlus2, Save } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { SaveMode } from "../../lib/settings";
import styles from "./SaveModeToggle.module.css";

interface SaveModeToggleProps {
  value: SaveMode;
  onChange: (mode: SaveMode) => void;
  disabled?: boolean;
}

export function SaveModeToggle({
  value,
  onChange,
  disabled = false,
}: SaveModeToggleProps) {
  const { t } = useTranslation();

  return (
    <div
      className={styles.saveModeToggle}
      role="radiogroup"
      aria-label={t("common.outputDestination")}
    >
      <button
        type="button"
        role="radio"
        aria-checked={value === "new_file"}
        className={`${styles.saveModeBtn} ${value === "new_file" ? styles.saveModeBtnActive : ""}`}
        onClick={() => onChange("new_file")}
        disabled={disabled}
      >
        <FilePlus2 size={14} />
        <span>{t("common.saveAsNewFile")}</span>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={value === "overwrite"}
        className={`${styles.saveModeBtn} ${value === "overwrite" ? styles.saveModeBtnDanger : ""}`}
        onClick={() => onChange("overwrite")}
        disabled={disabled}
      >
        <Save size={14} />
        <span>{t("common.overwriteOriginal")}</span>
      </button>
    </div>
  );
}
