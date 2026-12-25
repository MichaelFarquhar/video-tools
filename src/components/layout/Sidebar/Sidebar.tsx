import {
  Activity,
  LayoutGrid,
  Palette,
  RefreshCw,
  Settings,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "wouter";
import type { FfmpegStatus } from "@lib/ffmpeg";
import { ROUTES, parseToolId, toolPath } from "../../../App/routes";
import type { ToolDefinition } from "../../../tools/types";
import styles from "./Sidebar.module.css";

interface SidebarProps {
  tools: ToolDefinition[];
  inTauri: boolean;
  ffmpegStatus: FfmpegStatus | null;
  onRetryFfmpeg: () => void;
}

export function Sidebar({
  tools,
  inTauri,
  ffmpegStatus,
  onRetryFfmpeg,
}: SidebarProps) {
  const { t } = useTranslation();
  const [location] = useLocation();
  const activeToolId = parseToolId(location);
  const activeTool = activeToolId
    ? tools.find((tool) => tool.id === activeToolId)
    : undefined;
  const isHome = location === ROUTES.home;
  const isActivity = location === ROUTES.activity;
  const isSettings = location === ROUTES.settings;
  const isTheme = location === ROUTES.theme;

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

      <div className={styles.railInner}>
        <nav className={styles.primaryNav} aria-label={t("nav.mainViews")}>
          <Link
            href={ROUTES.home}
            className={`${styles.primaryItem} ${isHome ? styles.primaryItemActive : ""}`}
            aria-current={isHome ? "page" : undefined}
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
          </Link>

          <Link
            href={ROUTES.activity}
            className={`${styles.primaryItem} ${isActivity ? styles.primaryItemActive : ""}`}
            aria-current={isActivity ? "page" : undefined}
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
          </Link>

          <Link
            href={ROUTES.settings}
            className={`${styles.primaryItem} ${isSettings ? styles.primaryItemActive : ""}`}
            aria-current={isSettings ? "page" : undefined}
          >
            <span className={styles.primaryItemLeft}>
              <Settings
                size={15}
                strokeWidth={2}
                className={styles.primaryIcon}
              />
              <span>{t("nav.settings")}</span>
            </span>
            <span
              className={`${styles.primaryDot} ${isSettings ? styles.primaryDotActive : ""}`}
              aria-hidden="true"
            />
          </Link>

          <Link
            href={ROUTES.theme}
            className={`${styles.primaryItem} ${isTheme ? styles.primaryItemActive : ""}`}
            aria-current={isTheme ? "page" : undefined}
          >
            <span className={styles.primaryItemLeft}>
              <Palette
                size={15}
                strokeWidth={2}
                className={styles.primaryIcon}
              />
              <span>{t("nav.theme")}</span>
            </span>
            <span
              className={`${styles.primaryDot} ${isTheme ? styles.primaryDotActive : ""}`}
              aria-hidden="true"
            />
          </Link>
        </nav>

        <div className={styles.modulesBlock}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionLabel}>{t("nav.modules")}</span>
            <span className={styles.sectionLine} aria-hidden="true" />
          </div>

          <nav className={styles.nav} aria-label={t("nav.videoTools")}>
            {tools.map((tool) => {
              const Icon = tool.icon;
              const isActive = tool.id === activeToolId;
              return (
                <Link
                  key={tool.id}
                  href={toolPath(tool.id)}
                  data-tool-color={tool.color}
                  className={`${styles.cartridge} ${isActive ? styles.cartridgeActive : ""}`}
                  aria-current={isActive ? "page" : undefined}
                >
                  <span className={styles.iconTile}>
                    <Icon
                      size={16}
                      strokeWidth={2}
                      className={styles.moduleIcon}
                    />
                  </span>
                  <span className={styles.cartridgeName}>
                    {t(`tools.${tool.id}.name`)}
                  </span>
                </Link>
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
