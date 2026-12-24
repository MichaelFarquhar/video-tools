import { useState } from "react";
import { ChevronDown, ChevronUp, Megaphone, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@ui/Badge/Badge";
import { Button } from "@ui/Button/Button";
import { IconButton } from "@ui/IconButton/IconButton";
import styles from "./AnnouncementBanner.module.css";

export interface DashboardAnnouncement {
  id: string;
  badge: string;
  title: string;
  summary: string;
  changelog?: string[];
}

interface AnnouncementBannerProps {
  announcement: DashboardAnnouncement;
}

const DISMISS_STORAGE_PREFIX = "video-tools.announcement.dismissed.";

function isAnnouncementDismissed(id: string): boolean {
  try {
    return window.localStorage.getItem(`${DISMISS_STORAGE_PREFIX}${id}`) === "1";
  } catch {
    return false;
  }
}

function persistAnnouncementDismissed(id: string): void {
  try {
    window.localStorage.setItem(`${DISMISS_STORAGE_PREFIX}${id}`, "1");
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function AnnouncementBanner({ announcement }: AnnouncementBannerProps) {
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState<boolean>(() =>
    isAnnouncementDismissed(announcement.id),
  );
  const [expanded, setExpanded] = useState(false);

  if (dismissed) return null;

  const hasChangelog = (announcement.changelog?.length ?? 0) > 0;

  const handleDismiss = () => {
    persistAnnouncementDismissed(announcement.id);
    setDismissed(true);
  };

  return (
    <aside
      className={styles.banner}
      aria-label={t("home.announcement.ariaLabel")}
    >
      <div className={styles.accentBar} aria-hidden="true" />
      <div className={styles.main}>
        <div className={styles.topRow}>
          <div className={styles.copyBlock}>
            <div className={styles.headingRow}>
              <span className={styles.iconTile} aria-hidden="true">
                <Megaphone size={14} strokeWidth={2} />
              </span>
              <Badge variant="accent" className={styles.versionBadge}>
                {announcement.badge}
              </Badge>
              <h2 className={styles.title}>{announcement.title}</h2>
            </div>
            <p className={styles.summary}>{announcement.summary}</p>
          </div>

          <div className={styles.actions}>
            {hasChangelog && (
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={expanded}
                onClick={() => setExpanded((prev) => !prev)}
              >
                <span>
                  {expanded
                    ? t("home.announcement.hideChangelog")
                    : t("home.announcement.viewChangelog")}
                </span>
                {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </Button>
            )}
            <IconButton
              variant="ghost"
              size="sm"
              aria-label={t("home.announcement.dismiss")}
              title={t("home.announcement.dismiss")}
              onClick={handleDismiss}
            >
              <X size={14} />
            </IconButton>
          </div>
        </div>

        {hasChangelog && expanded && (
          <ul className={styles.changelogList}>
            {announcement.changelog?.map((entry, idx) => (
              <li
                key={`${announcement.id}-item-${idx}`}
                className={styles.changelogItem}
              >
                {entry}
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
