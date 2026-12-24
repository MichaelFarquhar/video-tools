import type { ReactNode } from "react";
import styles from "./Alert.module.css";

export type AlertVariant = "info" | "tool" | "success" | "warning" | "danger";

export interface AlertProps {
  variant?: AlertVariant;
  icon?: ReactNode;
  action?: ReactNode;
  role?: "alert" | "status";
  className?: string;
  children: ReactNode;
}

const VARIANT_CLASS: Record<AlertVariant, string> = {
  info: styles.info,
  tool: styles.tool,
  success: styles.success,
  warning: styles.warning,
  danger: styles.danger,
};

export function Alert({
  variant = "info",
  icon,
  action,
  role,
  className = "",
  children,
}: AlertProps) {
  return (
    <div
      role={role}
      className={`${styles.alert} ${VARIANT_CLASS[variant]} ${className}`.trim()}
    >
      <div className={styles.content}>
        {icon && <span className={styles.icon}>{icon}</span>}
        <div className={styles.body}>{children}</div>
      </div>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
