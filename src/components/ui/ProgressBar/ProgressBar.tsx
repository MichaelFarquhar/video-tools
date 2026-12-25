import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import styles from "./ProgressBar.module.css";

export type ProgressBarTone =
  | "tool"
  | "brand"
  | "success"
  | "warning"
  | "danger";
export type ProgressBarSize = "sm" | "md" | "lg";
export type ProgressBarVariant = "card" | "inline";

export interface ProgressBarProps {
  /** 0..100 for determinate progress, or null/undefined for indeterminate */
  percent?: number | null;
  /** Primary status message shown on the left */
  label?: string;
  /** Optional secondary detail (e.g. encoding speed or step count) */
  detail?: string | null;
  /** Color tone for the bar fill, percentage readout, and card border */
  tone?: ProgressBarTone;
  /** Track height */
  size?: ProgressBarSize;
  /** "card" wraps in a bordered surface container; "inline" renders bare */
  variant?: ProgressBarVariant;
  /** Show a spinning loader icon before the label when no custom icon is set */
  showSpinner?: boolean;
  /** Optional custom icon rendered before the label (overrides spinner) */
  icon?: ReactNode;
  /** Show numeric percentage readout when determinate (default true) */
  showPercent?: boolean;
  /** Accessible label fallback when `label` is omitted */
  "aria-label"?: string;
  className?: string;
}

const TONE_CLASS: Record<ProgressBarTone, string> = {
  tool: styles.toneTool,
  brand: styles.toneBrand,
  success: styles.toneSuccess,
  warning: styles.toneWarning,
  danger: styles.toneDanger,
};

const SIZE_CLASS: Record<ProgressBarSize, string> = {
  sm: styles.sizeSm,
  md: styles.sizeMd,
  lg: styles.sizeLg,
};

export function ProgressBar({
  percent,
  label,
  detail,
  tone = "tool",
  size = "md",
  variant = "card",
  showSpinner = true,
  icon,
  showPercent = true,
  "aria-label": ariaLabel,
  className = "",
}: ProgressBarProps) {
  const isDeterminate =
    percent !== null && percent !== undefined && Number.isFinite(percent);
  const clamped = isDeterminate
    ? Math.max(0, Math.min(100, percent))
    : undefined;
  const rounded = clamped !== undefined ? Math.round(clamped) : undefined;

  const hasMeta = Boolean(detail) || (showPercent && rounded !== undefined);
  const hasHeader = Boolean(label) || hasMeta;
  const leadingIcon =
    icon !== undefined ? (
      <span className={styles.icon}>{icon}</span>
    ) : showSpinner ? (
      <Loader2 size={14} className={styles.spin} />
    ) : null;

  return (
    <div
      className={`${styles.root} ${variant === "card" ? styles.card : styles.inline} ${TONE_CLASS[tone]} ${className}`.trim()}
    >
      {hasHeader && (
        <div className={styles.header}>
          {label && (
            <div className={styles.labelGroup}>
              {leadingIcon}
              <span className={styles.label}>{label}</span>
            </div>
          )}
          {hasMeta && (
            <div className={styles.meta}>
              {detail && <span className={styles.detail}>{detail}</span>}
              {showPercent && rounded !== undefined && (
                <span className={styles.percent}>{rounded}%</span>
              )}
            </div>
          )}
        </div>
      )}

      <div
        className={`${styles.track} ${SIZE_CLASS[size]}`}
        role="progressbar"
        aria-label={ariaLabel ?? label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rounded}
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
