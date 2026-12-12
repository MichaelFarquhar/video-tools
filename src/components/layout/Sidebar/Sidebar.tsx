import {
  Activity,
  Clapperboard,
  LayoutGrid,
  RefreshCw,
  Settings,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FfmpegStatus } from "../../../lib/ffmpeg";
import type { ToolDefinition } from "../../../tools/types";
import styles from "./Sidebar.module.css";

interface SidebarProps {
  tools: ToolDefinition[];
  activeId: string;
  homeId: string;
  activityId: string;
  settingsId: string;
  inTauri: boolean;
  ffmpegStatus: FfmpegStatus | null;
  onSelect: (id: string) => void;
  onRetryFfmpeg: () => void;
}

export function Sidebar({
  tools,
  activeId,
  homeId,
  activityId,
  settingsId,
  inTauri,
  ffmpegStatus,
  onSelect,
  onRetryFfmpeg,
}: SidebarProps) {
  const { t } = useTranslation();
  const activeTool = tools.find((tool) => tool.id === activeId);
  const isHome = activeId === homeId;
  const isActivity = activeId === activityId;
  const isSettings = activeId === settingsId;

  const statusLedClass =
    !inTauri || ffmpegStatus === null
      ? styles.ledPending
      : ffmpegStatus.available
        ? styles.ledOk
        : styles.ledMissing;

  const statusLabel = !inTauri
    ? t("nav.browserPreview")
    : ffmpegStatus === null
      ? t("nav.ffmpegChecking")
      : ffmpegStatus.available
        ? t("nav.ffmpegReady")
        : t("nav.ffmpegMissing");

  return (
    <aside
      className={styles.rail}
      data-tool-color={activeTool?.color}
      aria-label={t("nav.primary")}
    >
      <div className={styles.ambientGlow} aria-hidden="true" />

      <div className={styles.sidebarHeader}>
        <div className={styles.brand}>
          <div className={styles.brandMark}>
            <Clapperboard size={16} strokeWidth={2} />
          </div>
          <div className={styles.brandCopy}>
            <span className={styles.brandTitle}>{t("app.name")}</span>
            <span className={styles.brandSub}>{t("app.brandSub")}</span>
          </div>
        </div>

        <button
          type="button"
          className={`${styles.settingsBtn} ${isSettings ? styles.settingsBtnActive : ""}`}
          onClick={() => onSelect(settingsId)}
          aria-label={t("nav.settings")}
          title={t("nav.settings")}
        >
          <Settings size={15} strokeWidth={1.85} />
        </button>
      </div>

      <div className={styles.railInner}>
        <nav className={styles.primaryNav} aria-label={t("nav.mainViews")}>
          <button
            type="button"
            className={`${styles.primaryItem} ${isHome ? styles.primaryItemActive : ""}`}
            onClick={() => onSelect(homeId)}
          >
            <span className={styles.primaryItemLeft}>
              <LayoutGrid
                size={15}
                strokeWidth={2}
                className={styles.primaryIcon}
              />
              <span>{t("nav.dashboard")}</span>
            </span>
            <span
              className={`${styles.primaryDot} ${isHome ? styles.primaryDotActive : ""}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            className={`${styles.primaryItem} ${isActivity ? styles.primaryItemActive : ""}`}
            onClick={() => onSelect(activityId)}
          >
            <span className={styles.primaryItemLeft}>
              <Activity
                size={15}
                strokeWidth={2}
                className={styles.primaryIcon}
              />
              <span>{t("nav.activity")}</span>
            </span>
            <span
              className={`${styles.primaryDot} ${isActivity ? styles.primaryDotActive : ""}`}
              aria-hidden="true"
            />
          </button>
        </nav>

        <div className={styles.modulesBlock}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionLabel}>{t("nav.modules")}</span>
            <span className={styles.sectionLine} aria-hidden="true" />
          </div>

          <nav className={styles.nav} aria-label={t("nav.videoTools")}>
            {tools.map((tool) => {
              const Icon = tool.icon;
              const isActive = tool.id === activeId;
              return (
                <button
                  key={tool.id}
                  type="button"
                  data-tool-color={tool.color}
                  className={`${styles.cartridge} ${isActive ? styles.cartridgeActive : ""}`}
                  onClick={() => onSelect(tool.id)}
                >
                  <span className={styles.activeBar} aria-hidden="true" />
                  <span className={styles.iconTile}>
                    <Icon size={15} strokeWidth={1.85} />
                  </span>
                  <span className={styles.cartridgeCopy}>
                    <span className={styles.cartridgeName}>
                      {t(`tools.${tool.id}.name`)}
                    </span>
                    <span className={styles.cartridgeTagline}>
                      {t(`tools.${tool.id}.tagline`)}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <footer className={styles.railFooter}>
          <div className={styles.statusChip}>
            <span className={`${styles.led} ${statusLedClass}`} />
            <span className={styles.statusText}>{statusLabel}</span>
            {inTauri && ffmpegStatus && !ffmpegStatus.available && (
              <button
                type="button"
                className={styles.retryBtn}
                onClick={onRetryFfmpeg}
              >
                <RefreshCw size={11} />
                <span>{t("common.retry")}</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </aside>
  );
}
