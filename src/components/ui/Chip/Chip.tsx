import type { ButtonHTMLAttributes } from "react";
import styles from "./Chip.module.css";

export type ChipSize = "sm" | "md";
export type ChipAccent = "brand" | "tool";

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  size?: ChipSize;
  accent?: ChipAccent;
}

export function Chip({
  active = false,
  size = "md",
  accent = "tool",
  type = "button",
  className = "",
  children,
  ...rest
}: ChipProps) {
  return (
    <button
      type={type}
      className={[
        styles.chip,
        size === "sm" ? styles.sm : styles.md,
        accent === "brand" ? styles.accentBrand : styles.accentTool,
        active ? styles.active : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </button>
  );
}
