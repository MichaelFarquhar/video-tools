import {
  type ReactNode,
  createContext,
  useContext,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { FfmpegBanner } from "../../components/FfmpegBanner/FfmpegBanner";
import type { FfmpegStatus } from "../../lib/ffmpeg";
import type { AppSettings } from "../../lib/settings";
import type { ToolDefinition, ToolId } from "../../tools/types";
import styles from "./ModuleView.module.css";

const MODULE_HEADER_KEYS = {
  "combine-videos": {
    title: "tools.combine.title",
    subtitle: "tools.combine.subtitle",
  },
  "extract-frames": {
    title: "tools.frames.title",
    subtitle: "tools.frames.subtitle",
  },
  "preview-creator": {
    title: "tools.preview.title",
    subtitle: "tools.preview.subtitle",
  },
  metadata: {
    title: "tools.metadataUi.title",
    subtitle: "tools.metadataUi.subtitle",
  },
  transform: {
    title: "tools.transformUi.title",
    subtitle: "tools.transformUi.subtitle",
  },
  "fix-thumbnails": {
    title: "tools.fixThumbnailsUi.title",
    subtitle: "tools.fixThumbnailsUi.subtitle",
  },
} as const satisfies Record<ToolId, { title: string; subtitle: string }>;

const ModuleHeaderActionsContext = createContext<HTMLDivElement | null>(null);

interface ModuleHeaderActionsProps {
  children: ReactNode;
}

/**
 * Portals module-specific action buttons into the shared ModuleView header.
 */
export function ModuleHeaderActions({ children }: ModuleHeaderActionsProps) {
  const target = useContext(ModuleHeaderActionsContext);
  if (!target) return null;
  return createPortal(children, target);
}

interface ModuleViewProps {
  tool: ToolDefinition;
  ffmpegStatus: FfmpegStatus | null;
  settings: AppSettings;
}

export function ModuleView({ tool, ffmpegStatus, settings }: ModuleViewProps) {
  const { t } = useTranslation();
  const [headerActionsEl, setHeaderActionsEl] =
    useState<HTMLDivElement | null>(null);

  const Icon = tool.icon;
  const ActiveComponent = tool.component;
  const headerKeys = MODULE_HEADER_KEYS[tool.id];

  return (
    <section className={styles.moduleView}>
      <header className={styles.moduleHeader}>
        <div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <Icon size={14} strokeWidth={2} />
            </span>
            <h1>{t(headerKeys.title)}</h1>
          </div>
          <p className={styles.subtitle}>{t(headerKeys.subtitle)}</p>
        </div>
        <div ref={setHeaderActionsEl} className={styles.headerActions} />
      </header>

      <FfmpegBanner ffmpegStatus={ffmpegStatus} />

      <ModuleHeaderActionsContext.Provider value={headerActionsEl}>
        <ActiveComponent ffmpegStatus={ffmpegStatus} settings={settings} />
      </ModuleHeaderActionsContext.Provider>
    </section>
  );
}
