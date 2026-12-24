import type { ButtonHTMLAttributes } from "react";
import styles from "./IconButton.module.css";

export type IconButtonVariant = "default" | "danger" | "ghost";
export type IconButtonSize = "sm" | "md";

export interface IconButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  "aria-label": string;
}

const VARIANT_CLASS: Record<IconButtonVariant, string> = {
  default: styles.default,
  danger: styles.danger,
  ghost: styles.ghost,
};

const SIZE_CLASS: Record<IconButtonSize, string> = {
  sm: styles.sm,
  md: styles.md,
};

export function IconButton({
  variant = "default",
  size = "md",
  type = "button",
  className = "",
  children,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={`${styles.iconBtn} ${VARIANT_CLASS[variant]} ${SIZE_CLASS[size]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
