import { Redirect, Route, Switch, useLocation } from "wouter";
import { ActivityView } from "@views/ActivityView/ActivityView";
import { DashboardView } from "@views/DashboardView/DashboardView";
import { ModuleView } from "@views/ModuleView/ModuleView";
import { SettingsView } from "@views/SettingsView/SettingsView";
import { ThemeView } from "@views/ThemeView/ThemeView";
import type { FfmpegStatus } from "@lib/ffmpeg";
import type { AppSettings } from "@lib/settings";
import type { ToolDefinition } from "../tools/types";
import { ROUTES, toolPath } from "./routes";

export interface AppRoutesProps {
  visibleTools: ToolDefinition[];
  ffmpegStatus: FfmpegStatus | null;
  settings: AppSettings;
  inTauri: boolean;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onResetSettings: () => Promise<void>;
  onRetryFfmpeg: () => void;
}

export function AppRoutes({
  visibleTools,
  ffmpegStatus,
  settings,
  inTauri,
  onUpdateSettings,
  onResetSettings,
  onRetryFfmpeg,
}: AppRoutesProps) {
  const [, navigate] = useLocation();

  return (
    <Switch>
      <Route path={ROUTES.home}>
        <DashboardView
          tools={visibleTools}
          ffmpegStatus={ffmpegStatus}
          onSelectTool={(toolId) => navigate(toolPath(toolId))}
          onNavigateSettings={() => navigate(ROUTES.settings)}
        />
      </Route>

      <Route path={ROUTES.activity}>
        <ActivityView />
      </Route>

      <Route path={ROUTES.settings}>
        <SettingsView
          settings={settings}
          ffmpegStatus={ffmpegStatus}
          inTauri={inTauri}
          onUpdateSettings={onUpdateSettings}
          onResetSettings={onResetSettings}
          onRetryFfmpeg={onRetryFfmpeg}
        />
      </Route>

      <Route path={ROUTES.theme}>
        <ThemeView />
      </Route>

      <Route path={ROUTES.toolPattern}>
        {(params) => {
          const tool = visibleTools.find((t) => t.id === params.toolId);
          if (!tool) {
            return <Redirect to={ROUTES.home} replace />;
          }
          return (
            <ModuleView
              tool={tool}
              ffmpegStatus={ffmpegStatus}
              settings={settings}
            />
          );
        }}
      </Route>

      <Route>
        <Redirect to={ROUTES.home} replace />
      </Route>
    </Switch>
  );
}
