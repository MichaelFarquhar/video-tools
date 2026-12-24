import type { SelectHTMLAttributes } from "react";
import styles from "./Select.module.css";

export type SelectSurface = "elevated" | "recessed";
export type SelectAccent = "brand" | "tool";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  surface?: SelectSurface;
  accent?: SelectAccent;
}

export function Select({
  surface = "elevated",
  accent = "tool",
  className = "",
  children,
  ...rest
}: SelectProps) {
  return (
    <select
      className={[
        styles.select,
        surface === "recessed" ? styles.recessed : styles.elevated,
        accent === "brand" ? styles.accentBrand : styles.accentTool,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </select>
  );
}
