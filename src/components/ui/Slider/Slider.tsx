import type { ReactNode } from "react";
import styles from "./Slider.module.css";

export interface SliderProps {
  id?: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  valueLabel?: ReactNode;
  badge?: string;
  "aria-label"?: string;
  className?: string;
}

export function Slider({
  id,
  min,
  max,
  step = 1,
  value,
  onChange,
  disabled = false,
  valueLabel,
  badge,
  "aria-label": ariaLabel,
  className = "",
}: SliderProps) {
  return (
    <div className={`${styles.sliderControl} ${className}`.trim()}>
      <input
        id={id}
        type="range"
        className={styles.range}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {(valueLabel !== undefined || badge) && (
        <span className={styles.valueReadout}>
          {valueLabel !== undefined && <strong>{valueLabel}</strong>}
          {badge && <span className={styles.badge}>{badge}</span>}
        </span>
      )}
    </div>
  );
}
