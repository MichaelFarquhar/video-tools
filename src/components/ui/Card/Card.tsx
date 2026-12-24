import type { ReactNode } from "react";
import styles from "./Card.module.css";

export type CardVariant = "default" | "recessed" | "dashed";
export type CardPadding = "none" | "sm" | "md" | "lg";

export interface CardProps {
  variant?: CardVariant;
  padding?: CardPadding;
  className?: string;
  children: ReactNode;
}

const VARIANT_CLASS: Record<CardVariant, string> = {
  default: styles.default,
  recessed: styles.recessed,
  dashed: styles.dashed,
};

const PADDING_CLASS: Record<CardPadding, string> = {
  none: styles.padNone,
  sm: styles.padSm,
  md: styles.padMd,
  lg: styles.padLg,
};

export function Card({
  variant = "default",
  padding = "md",
  className = "",
  children,
}: CardProps) {
  return (
    <div
      className={`${styles.card} ${VARIANT_CLASS[variant]} ${PADDING_CLASS[padding]} ${className}`.trim()}
    >
      {children}
    </div>
  );
}
