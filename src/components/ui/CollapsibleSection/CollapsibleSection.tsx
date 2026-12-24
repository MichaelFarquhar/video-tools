import { type ReactNode, useState } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./CollapsibleSection.module.css";

export interface CollapsibleSectionProps {
  title: string;
  icon?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}

export function CollapsibleSection({
  title,
  icon,
  defaultOpen = true,
  className = "",
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={`${styles.sectionCard}${open ? "" : ` ${styles.collapsed}`} ${className}`.trim()}
    >
      <button
        type="button"
        className={styles.header}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <div className={styles.titleGroup}>
          {icon && <span className={styles.icon}>{icon}</span>}
          <h2 className={styles.title}>{title}</h2>
        </div>
        <span
          className={`${styles.chevron}${open ? ` ${styles.chevronOpen}` : ""}`}
          aria-hidden="true"
        >
          <ChevronDown size={16} />
        </span>
      </button>
      {open && <div className={styles.body}>{children}</div>}
    </div>
  );
}
