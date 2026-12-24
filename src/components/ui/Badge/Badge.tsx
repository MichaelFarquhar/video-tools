import type { ReactNode } from "react";
import styles from "./Badge.module.css";

export type BadgeVariant =
  | "neutral"
  | "accent"
  | "tool"
  | "success"
  | "warning"
  | "danger";

export type BadgeSize = "sm" | "md";

export interface BadgeProps {
  variant?: BadgeVariant;
  size?: BadgeSize;
  role?: "status";
  className?: string;
  children: ReactNode;
}

const VARIANT_CLASS: Record<BadgeVariant, string> = {
  neutral: styles.neutral,
  accent: styles.accent,
  tool: styles.tool,
  success: styles.success,
  warning: styles.warning,
  danger: styles.danger,
};

export function Badge({
  variant = "neutral",
  size = "sm",
  role,
  className = "",
  children,
}: BadgeProps) {
  return (
    <span
      role={role}
      className={`${styles.badge} ${VARIANT_CLASS[variant]} ${size === "md" ? styles.md : styles.sm} ${className}`.trim()}
    >
      {children}
    </span>
  );
}
