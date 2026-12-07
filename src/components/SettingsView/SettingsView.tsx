import { Settings } from "lucide-react";
import styles from "./SettingsView.module.css";

export function SettingsView() {
  return (
    <section className={styles.view}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <span className={styles.titleIcon}>
            <Settings size={14} strokeWidth={2} />
          </span>
          <h1>Settings</h1>
        </div>
        <p className={styles.muted}>
          Configure FFmpeg paths, output defaults, and application preferences.
        </p>
      </header>

      <div className={styles.emptyCard}>
        <div className={styles.emptyIcon}>
          <Settings size={22} strokeWidth={1.75} />
        </div>
        <h2 className={styles.emptyTitle}>Settings coming soon</h2>
        <p className={styles.emptyDesc}>
          Application and engine configuration options will live here.
        </p>
      </div>
    </section>
  );
}
