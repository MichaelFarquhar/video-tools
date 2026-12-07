import { Loader2 } from "lucide-react";
import styles from "./ProgressBar.module.css";

export interface ProgressBarProps {
  /** 0..100 for determinate progress, or null/undefined for indeterminate */
  percent?: number | null;
  /** Primary status message shown on the left */
  label: string;
  /** Optional secondary detail (e.g. encoding speed) */
  detail?: string | null;
}

export function ProgressBar({ percent, label, detail }: ProgressBarProps) {
  const isDeterminate =
    percent !== null && percent !== undefined && Number.isFinite(percent);
  const clamped = isDeterminate
    ? Math.max(0, Math.min(100, percent))
    : undefined;

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <div className={styles.labelGroup}>
          <Loader2 size={14} className={styles.spin} />
          <span className={styles.label}>{label}</span>
        </div>
        <div className={styles.meta}>
          {detail && <span className={styles.detail}>{detail}</span>}
          {clamped !== undefined && (
            <span className={styles.percent}>{Math.round(clamped)}%</span>
          )}
        </div>
      </div>

      <div
        className={styles.track}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped !== undefined ? Math.round(clamped) : undefined}
      >
        {clamped !== undefined ? (
          <div className={styles.fill} style={{ width: `${clamped}%` }} />
        ) : (
          <div className={styles.indeterminate} />
        )}
      </div>
    </div>
  );
}
