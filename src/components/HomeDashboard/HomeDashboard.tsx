import { LayoutGrid, Sparkles } from "lucide-react";
import type { FfmpegStatus } from "../../lib/ffmpeg";
import { TOOLS } from "../../tools/registry";
import { FfmpegBanner } from "../FfmpegBanner/FfmpegBanner";
import styles from "./HomeDashboard.module.css";

interface HomeDashboardProps {
  ffmpegStatus: FfmpegStatus | null;
  onSelectTool: (toolId: string) => void;
}

export function HomeDashboard({
  ffmpegStatus,
  onSelectTool,
}: HomeDashboardProps) {
  return (
    <section className={styles.view}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <div className={styles.eyebrow}>
            <Sparkles size={13} />
            <span>Local FFmpeg Studio</span>
          </div>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>
              <LayoutGrid size={14} strokeWidth={2} />
            </span>
            <h1>Video Tools</h1>
          </div>
          <p className={styles.muted}>
            Fast, lossless-first desktop utilities for organizing, inspecting, and
            processing your video files—everything runs locally on your machine.
          </p>
        </div>
      </header>

      <FfmpegBanner ffmpegStatus={ffmpegStatus} />

      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionLabel}>
            Available Tools ({TOOLS.length})
          </span>
        </div>

        <div className={styles.toolGrid}>
          {TOOLS.map((tool) => {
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
                  <div className={styles.toolCardTitle}>{tool.name}</div>
                  <p className={styles.toolCardDesc}>{tool.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
