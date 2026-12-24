import { Activity } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card } from "@ui/Card/Card";
import { PageHeader } from "@ui/PageHeader/PageHeader";
import styles from "./ActivityView.module.css";

export function ActivityView() {
  const { t } = useTranslation();

  return (
    <section className={styles.view}>
      <PageHeader
        title={t("activity.title")}
        icon={<Activity size={14} strokeWidth={2} />}
      />

      <Card padding="lg" className={styles.emptyCard}>
        <div className={styles.emptyIcon}>
          <Activity size={22} strokeWidth={1.75} />
        </div>
        <h2 className={styles.emptyTitle}>{t("activity.emptyTitle")}</h2>
        <p className={styles.emptyDesc}>{t("activity.emptyDesc")}</p>
      </Card>
    </section>
  );
}
