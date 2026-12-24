import type { ReactNode } from "react";
import styles from "./Field.module.css";

export interface FieldProps {
  label: string;
  htmlFor?: string;
  code?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}

export function Field({
  label,
  htmlFor,
  code,
  hint,
  className = "",
  children,
}: FieldProps) {
  return (
    <div className={`${styles.field} ${className}`.trim()}>
      <div className={styles.labelRow}>
        {htmlFor ? (
          <label htmlFor={htmlFor} className={styles.label}>
            {label}
          </label>
        ) : (
          <span className={styles.label}>{label}</span>
        )}
        {code && <code className={styles.code}>{code}</code>}
      </div>
      {children}
      {hint && <span className={styles.hint}>{hint}</span>}
    </div>
  );
}
