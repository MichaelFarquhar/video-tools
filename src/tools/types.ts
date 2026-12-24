import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import type { FfmpegStatus } from "../lib/ffmpeg";
import type { AppSettings } from "../lib/settings";

export interface ToolProps {
  ffmpegStatus: FfmpegStatus | null;
  settings: AppSettings;
}

export type ToolColor = "cyan" | "orange" | "violet" | "rose" | "emerald";

/** Display strings live in locales under `tools.<id>.*`. */
export type ToolId =
  | "combine-videos"
  | "extract-frames"
  | "preview-creator"
  | "metadata"
  | "transform"
  | "fix-thumbnails";

export interface ToolDefinition {
  id: ToolId;
  icon: LucideIcon;
  color: ToolColor;
  /** Number of `tools.<id>.highlights.<n>` entries (default 3) */
  highlightCount?: number;
  component: ComponentType<ToolProps>;
}
