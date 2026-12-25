import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { useLocation } from "wouter";
import { Sidebar } from "../components/layout/Sidebar/Sidebar";
import { type FfmpegStatus, checkFfmpeg } from "@lib/ffmpeg";
import {
  type AppSettings,
  DEFAULT_SETTINGS,
  getSettings,
  resetSettings,
  saveSettings,
} from "@lib/settings";
import { getVisibleTools } from "../tools/modulePrefs";
import { AppRoutes } from "./AppRoutes";
import { parseToolId } from "./routes";
import styles from "./App.module.css";

function App() {
  const [location] = useLocation();
  const [ffmpegStatus, setFfmpegStatus] = useState<FfmpegStatus | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const inTauri = isTauri();

  const refreshFfmpeg = useCallback(async () => {
    if (!inTauri) return;
    try {
      setFfmpegStatus(await checkFfmpeg());
    } catch {
      setFfmpegStatus({
        available: false,
        ffmpegVersion: null,
        ffprobeAvailable: false,
      });
    }
  }, [inTauri]);

  useEffect(() => {
    if (!inTauri) return;
    let cancelled = false;
    getSettings()
      .then((loaded) => {
        if (!cancelled) setSettings(loaded);
      })
      .catch(() => {
        // Keep defaults if settings fail to load
      })
      .finally(() => {
        if (!cancelled) void refreshFfmpeg();
      });
    return () => {
      cancelled = true;
    };
  }, [inTauri, refreshFfmpeg]);

  const handleUpdateSettings = useCallback(
    async (next: AppSettings) => {
      const binaryChanged =
        next.ffmpegPath !== settings.ffmpegPath ||
        next.ffprobePath !== settings.ffprobePath;

      if (!inTauri) {
        setSettings(next);
        return;
      }

      const saved = await saveSettings(next);
      setSettings(saved);
      if (binaryChanged) {
        void refreshFfmpeg();
      }
    },
    [inTauri, settings.ffmpegPath, settings.ffprobePath, refreshFfmpeg],
  );

  const handleResetSettings = useCallback(async () => {
    const binaryChanged =
      settings.ffmpegPath !== DEFAULT_SETTINGS.ffmpegPath ||
      settings.ffprobePath !== DEFAULT_SETTINGS.ffprobePath;

    if (!inTauri) {
      setSettings(DEFAULT_SETTINGS);
      return;
    }

    const saved = await resetSettings();
    setSettings(saved);
    if (binaryChanged) {
      void refreshFfmpeg();
    }
  }, [inTauri, settings.ffmpegPath, settings.ffprobePath, refreshFfmpeg]);

  const visibleTools = getVisibleTools(settings);
  const activeToolId = parseToolId(location);
  const activeTool = activeToolId
    ? visibleTools.find((tool) => tool.id === activeToolId)
    : undefined;

  return (
    <div className={styles.appShell}>
      <div className={styles.sidebarSlot}>
        <Sidebar
          tools={visibleTools}
          inTauri={inTauri}
          ffmpegStatus={ffmpegStatus}
          onRetryFfmpeg={() => void refreshFfmpeg()}
        />
      </div>

      <main
        className={styles.workspace}
        data-tool-color={activeTool?.color}
      >
        <AppRoutes
          visibleTools={visibleTools}
          ffmpegStatus={ffmpegStatus}
          settings={settings}
          inTauri={inTauri}
          onUpdateSettings={handleUpdateSettings}
          onResetSettings={handleResetSettings}
          onRetryFfmpeg={() => void refreshFfmpeg()}
        />
      </main>
    </div>
  );
}

export default App;
