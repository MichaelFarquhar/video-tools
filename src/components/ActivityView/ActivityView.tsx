import { Activity } from "lucide-react";
import { useTranslation } from "react-i18next";
import styles from "./ActivityView.module.css";

export function ActivityView() {
  const { t } = useTranslation();

  return (
    <section className={styles.view}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <span className={styles.titleIcon}>
            <Activity size={14} strokeWidth={2} />
          </span>
          <h1>{t("activity.title")}</h1>
        </div>
        <p className={styles.muted}>{t("activity.description")}</p>
      </header>

      <div className={styles.emptyCard}>
        <div className={styles.emptyIcon}>
          <Activity size={22} strokeWidth={1.75} />
        </div>
        <h2 className={styles.emptyTitle}>{t("activity.emptyTitle")}</h2>
        <p className={styles.emptyDesc}>{t("activity.emptyDesc")}</p>
      </div>
    </section>
  );
}
