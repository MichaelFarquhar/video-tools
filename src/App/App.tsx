import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { ActivityView } from "../components/ActivityView/ActivityView";
import { HomeDashboard } from "../components/HomeDashboard/HomeDashboard";
import { SettingsView } from "../components/SettingsView/SettingsView";
import { Sidebar } from "../components/layout/Sidebar/Sidebar";
import { type FfmpegStatus, checkFfmpeg } from "../lib/ffmpeg";
import { TOOLS } from "../tools/registry";
import styles from "./App.module.css";

const HOME_ID = "home";
const ACTIVITY_ID = "activity";
const SETTINGS_ID = "settings";

function App() {
  const [activeId, setActiveId] = useState<string>(HOME_ID);
  const [ffmpegStatus, setFfmpegStatus] = useState<FfmpegStatus | null>(null);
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
    void refreshFfmpeg();
  }, [refreshFfmpeg]);

  const activeTool = TOOLS.find((t) => t.id === activeId);
  const ActiveComponent = activeTool?.component;

  return (
    <div className={styles.appShell}>
      <div className={styles.sidebarSlot}>
        <Sidebar
          tools={TOOLS}
          activeId={activeId}
          homeId={HOME_ID}
          activityId={ACTIVITY_ID}
          settingsId={SETTINGS_ID}
          inTauri={inTauri}
          ffmpegStatus={ffmpegStatus}
          onSelect={setActiveId}
          onRetryFfmpeg={() => void refreshFfmpeg()}
        />
      </div>

      <main
        className={styles.workspace}
        data-tool-color={activeTool?.color}
      >
        {ActiveComponent ? (
          <ActiveComponent ffmpegStatus={ffmpegStatus} />
        ) : activeId === ACTIVITY_ID ? (
          <ActivityView />
        ) : activeId === SETTINGS_ID ? (
          <SettingsView />
        ) : (
          <HomeDashboard
            ffmpegStatus={ffmpegStatus}
            onSelectTool={setActiveId}
          />
        )}
      </main>
    </div>
  );
}

export default App;
