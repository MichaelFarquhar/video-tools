import { LayoutGrid, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FfmpegStatus } from "../../lib/ffmpeg";
import type { ToolDefinition } from "../../tools/types";
import { FfmpegBanner } from "../../components/FfmpegBanner/FfmpegBanner";
import styles from "./DashboardView.module.css";

interface DashboardViewProps {
  tools: ToolDefinition[];
  ffmpegStatus: FfmpegStatus | null;
  onSelectTool: (toolId: string) => void;
}

export function DashboardView({
  tools,
  ffmpegStatus,
  onSelectTool,
}: DashboardViewProps) {
  const { t } = useTranslation();

  return (
    <section className={styles.view}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <div className={styles.eyebrow}>
            <Sparkles size={13} />
            <span>{t("home.eyebrow")}</span>
          </div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <LayoutGrid size={14} strokeWidth={2} />
            </span>
            <h1>{t("home.title")}</h1>
          </div>
          <p className={styles.muted}>{t("home.description")}</p>
        </div>
      </header>

      <FfmpegBanner ffmpegStatus={ffmpegStatus} />

      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionLabel}>
            {t("home.availableTools", { count: tools.length })}
          </span>
        </div>

        {tools.length === 0 ? (
          <p className={styles.emptyModules}>{t("home.noModules")}</p>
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
