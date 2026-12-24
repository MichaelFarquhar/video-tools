import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@ui/Button/Button";
import { Card } from "@ui/Card/Card";
import {
  AnnouncementBanner,
  type DashboardAnnouncement,
} from "../../components/AnnouncementBanner/AnnouncementBanner";
import { FfmpegBanner } from "../../components/FfmpegBanner/FfmpegBanner";
import type { FfmpegStatus } from "../../lib/ffmpeg";
import type { ToolDefinition } from "../../tools/types";
import styles from "./DashboardView.module.css";

interface DashboardViewProps {
  tools: ToolDefinition[];
  ffmpegStatus: FfmpegStatus | null;
  onSelectTool: (toolId: string) => void;
  onNavigateSettings: () => void;
}

export function DashboardView({
  tools,
  ffmpegStatus,
  onSelectTool,
  onNavigateSettings,
}: DashboardViewProps) {
  const { t } = useTranslation();

  const announcement: DashboardAnnouncement = {
    id: "release-0-1-0",
    badge: t("home.announcement.badge"),
    title: t("home.announcement.title"),
    summary: t("home.announcement.summary"),
    changelog: [
      t("home.announcement.changelog.0"),
      t("home.announcement.changelog.1"),
      t("home.announcement.changelog.2"),
    ],
  };

  return (
    <section className={styles.view}>
      <AnnouncementBanner announcement={announcement} />

      <FfmpegBanner ffmpegStatus={ffmpegStatus} />

      {/* Available Tools */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionLabel}>
            {t("home.availableTools", { count: tools.length })}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={onNavigateSettings}
          >
            <span>{t("home.manageModules")}</span>
            <ArrowRight size={13} />
          </Button>
        </div>

        {tools.length === 0 ? (
          <Card variant="dashed" padding="md">
            <p className={styles.emptyModules}>{t("home.noModules")}</p>
          </Card>
        ) : (
          <div className={styles.toolGrid}>
            {tools.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  data-tool-color={tool.color}
                  className={styles.toolCard}
                  onClick={() => onSelectTool(tool.id)}
                >
                  <span className={styles.cardAccentBar} aria-hidden="true" />
                  <span className={styles.cardAmbient} aria-hidden="true" />

                  <div className={styles.toolCardIcon}>
                    <Icon size={30} strokeWidth={1.75} />
                  </div>

                  <div className={styles.toolCardBody}>
                    <div className={styles.toolCardTitle}>
                      {t(`tools.${tool.id}.name`)}
                    </div>
                    <p className={styles.toolCardDesc}>
                      {t(`tools.${tool.id}.description`)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
