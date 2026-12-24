import type { ReactNode } from "react";
import styles from "./SegmentedControl.module.css";

export type SegmentedOptionTone = "default" | "danger" | "warning";

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
  icon?: ReactNode;
  tone?: SegmentedOptionTone;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string | number> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  disabled?: boolean;
  accent?: "brand" | "tool";
  surface?: "recessed" | "surface";
  className?: string;
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  disabled = false,
  accent = "tool",
  surface = "recessed",
  className = "",
}: SegmentedControlProps<T>) {
  return (
    <div
      className={`${styles.segmented} ${surface === "surface" ? styles.surface : styles.recessed} ${className}`.trim()}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        const activeClass = !active
          ? ""
          : opt.tone === "danger"
            ? styles.activeDanger
            : opt.tone === "warning"
              ? styles.activeWarning
              : accent === "brand"
                ? styles.activeBrand
                : styles.activeTool;

        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={active}
            className={`${styles.option} ${activeClass}`.trim()}
            onClick={() => onChange(opt.value)}
            disabled={disabled || opt.disabled}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
