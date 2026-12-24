import type { ReactNode } from "react";
import styles from "./PageHeader.module.css";

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  icon: ReactNode;
  accent?: "brand" | "tool";
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  icon,
  accent = "brand",
  actions,
  className = "",
}: PageHeaderProps) {
  return (
    <header className={`${styles.header} ${className}`.trim()}>
      <div className={styles.copy}>
        <div className={styles.titleRow}>
          <span
            className={`${styles.titleIcon} ${accent === "tool" ? styles.iconTool : styles.iconBrand}`}
          >
            {icon}
          </span>
          <h1 className={styles.title}>{title}</h1>
        </div>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
