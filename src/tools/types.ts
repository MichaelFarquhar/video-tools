import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import type { FfmpegStatus } from "../lib/ffmpeg";
import type { AppSettings } from "../lib/settings";

export interface ToolProps {
  ffmpegStatus: FfmpegStatus | null;
  settings: AppSettings;
}

export type ToolColor = "cyan" | "orange" | "violet" | "rose" | "emerald";

export interface ToolDefinition {
  id: string;
  name: string;
  tagline: string;
  description: string;
  icon: LucideIcon;
  color: ToolColor;
  highlights?: string[];
  badge?: string;
  component: ComponentType<ToolProps>;
}
