import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./SettingsView.module.css";

interface SettingsSectionProps {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}

export function SettingsSection({
  title,
  icon,
  children,
}: SettingsSectionProps) {
  const [open, setOpen] = useState(true);

  return (
    <div
      className={`${styles.sectionCard}${open ? "" : ` ${styles.sectionCardCollapsed}`}`}
    >
      <button
        type="button"
        className={styles.sectionHeader}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <div className={styles.sectionTitleGroup}>
          <span className={styles.sectionIcon}>{icon}</span>
          <h2 className={styles.sectionTitle}>{title}</h2>
        </div>
        <span
          className={`${styles.sectionChevron}${open ? ` ${styles.sectionChevronOpen}` : ""}`}
          aria-hidden="true"
        >
          <ChevronDown size={16} />
        </span>
      </button>
      {open && <div className={styles.sectionBody}>{children}</div>}
    </div>
  );
}
