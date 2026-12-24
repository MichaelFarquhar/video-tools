import type { ReactNode } from "react";
import styles from "./Tabs.module.css";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  count?: number;
  hasIndicator?: boolean;
  disabled?: boolean;
}

export interface TabsProps<T extends string> {
  tabs: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  disabled?: boolean;
  surface?: "surface" | "recessed";
  className?: string;
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
  disabled = false,
  surface = "surface",
  className = "",
}: TabsProps<T>) {
  return (
    <div
      className={`${styles.tabList} ${surface === "recessed" ? styles.recessed : styles.surface} ${className}`.trim()}
      role="tablist"
      aria-label={ariaLabel}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`${styles.tab} ${active ? styles.tabActive : ""}`}
            onClick={() => onChange(tab.id)}
            disabled={disabled || tab.disabled}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className={styles.count}>{tab.count}</span>
            )}
            {tab.hasIndicator && (
              <span className={styles.indicator} aria-hidden="true" />
            )}
          </button>
        );
      })}
    </div>
  );
}
