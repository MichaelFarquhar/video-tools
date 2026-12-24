import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { ActivityView } from "@views/ActivityView/ActivityView";
import { DashboardView } from "@views/DashboardView/DashboardView";
import { ModuleView } from "@views/ModuleView/ModuleView";
import { SettingsView } from "@views/SettingsView/SettingsView";
import { ThemeView } from "@views/ThemeView/ThemeView";
import { Sidebar } from "../components/layout/Sidebar/Sidebar";
import { type FfmpegStatus, checkFfmpeg } from "../lib/ffmpeg";
import {
  type AppSettings,
  DEFAULT_SETTINGS,
  getSettings,
  resetSettings,
  saveSettings,
} from "../lib/settings";
import { getVisibleTools } from "../tools/modulePrefs";
import { TOOLS } from "../tools/registry";
import styles from "./App.module.css";

const HOME_ID = "home";
const ACTIVITY_ID = "activity";
const SETTINGS_ID = "settings";
const THEME_ID = "theme";

function App() {
  const [activeId, setActiveId] = useState<string>(HOME_ID);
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
  const activeTool = TOOLS.find((t) => t.id === activeId);
  const activeToolVisible =
    activeTool != null && visibleTools.some((tool) => tool.id === activeId);

  useEffect(() => {
    if (activeTool != null && !activeToolVisible) {
      setActiveId(HOME_ID);
    }
  }, [activeTool, activeToolVisible]);

  return (
    <div className={styles.appShell}>
      <div className={styles.sidebarSlot}>
        <Sidebar
          tools={visibleTools}
          activeId={activeId}
          homeId={HOME_ID}
          activityId={ACTIVITY_ID}
          settingsId={SETTINGS_ID}
          themeId={THEME_ID}
          inTauri={inTauri}
          ffmpegStatus={ffmpegStatus}
          onSelect={setActiveId}
          onRetryFfmpeg={() => void refreshFfmpeg()}
        />
      </div>

      <main
        className={styles.workspace}
        data-tool-color={activeToolVisible ? activeTool?.color : undefined}
      >
        {activeTool && activeToolVisible ? (
          <ModuleView
            tool={activeTool}
            ffmpegStatus={ffmpegStatus}
            settings={settings}
          />
        ) : activeId === ACTIVITY_ID ? (
          <ActivityView />
        ) : activeId === SETTINGS_ID ? (
          <SettingsView
            settings={settings}
            ffmpegStatus={ffmpegStatus}
            inTauri={inTauri}
            onUpdateSettings={handleUpdateSettings}
            onResetSettings={handleResetSettings}
            onRetryFfmpeg={() => void refreshFfmpeg()}
          />
        ) : activeId === THEME_ID ? (
          <ThemeView />
        ) : (
          <DashboardView
            tools={visibleTools}
            ffmpegStatus={ffmpegStatus}
            onSelectTool={setActiveId}
            onNavigateSettings={() => setActiveId(SETTINGS_ID)}
          />
        )}
      </main>
    </div>
  );
}

export default App;
