import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import styles from "./BottomBar.module.css";

interface BottomBarProps {
  /** Left-side contextual information, options, or status summary */
  children?: ReactNode;
  /** Right-side primary save/export button and optional secondary actions */
  actions?: ReactNode;
  /** Accessible label for the bottom bar region */
  ariaLabel?: string;
}

export function BottomBar({ children, actions, ariaLabel }: BottomBarProps) {
  const { t } = useTranslation();

  return (
    <>
      <div className={styles.spacer} aria-hidden="true" />
      <div
        className={styles.bar}
        role="region"
        aria-label={ariaLabel ?? t("common.pageActions")}
      >
        <div className={styles.inner}>
          <div className={styles.info}>{children}</div>
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
      </div>
    </>
  );
}
