import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import type { FfmpegStatus } from "../lib/ffmpeg";

export interface ToolProps {
  ffmpegStatus: FfmpegStatus | null;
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
