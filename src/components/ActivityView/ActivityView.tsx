import { Activity } from "lucide-react";
import styles from "./ActivityView.module.css";

export function ActivityView() {
  return (
    <section className={styles.view}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <span className={styles.titleIcon}>
            <Activity size={14} strokeWidth={2} />
          </span>
          <h1>Activity</h1>
        </div>
        <p className={styles.muted}>
          Track recent jobs, exports, and FFmpeg tasks.
        </p>
      </header>

      <div className={styles.emptyCard}>
        <div className={styles.emptyIcon}>
          <Activity size={22} strokeWidth={1.75} />
        </div>
        <h2 className={styles.emptyTitle}>No activity yet</h2>
        <p className={styles.emptyDesc}>
          Completed renders and processing history will appear here.
        </p>
      </div>
    </section>
  );
}
