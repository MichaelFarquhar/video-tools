import { invoke } from "@tauri-apps/api/core";
import { type ImageFormat, parentDir } from "@lib/ffmpeg";

export type SaveMode = "new_file" | "overwrite";
export type EncodingPreset =
  | "ultrafast"
  | "veryfast"
  | "fast"
  | "medium"
  | "slow";
export type PreviewFormat = "mp4" | "mkv" | "webm";
export type AudioBitrateKbps = 128 | 192 | 256 | 320;

export interface AppSettings {
  ffmpegPath: string;
  ffprobePath: string;
  defaultOutputDir: string;
  defaultSaveMode: SaveMode;
  autoRevealOutput: boolean;
  encodingPreset: EncodingPreset;
  videoCrf: number;
  audioBitrateKbps: AudioBitrateKbps;
  defaultImageFormat: ImageFormat;
  imageQuality: number;
  defaultPreviewFormat: PreviewFormat;
  preferLosslessRotate: boolean;
  autoCropBlackBars: boolean;
  /** Empty = registry order. */
  moduleOrder: string[];
  /** Empty = none hidden. */
  hiddenModules: string[];
}

export const DEFAULT_SETTINGS: AppSettings = {
  ffmpegPath: "",
  ffprobePath: "",
  defaultOutputDir: "",
  defaultSaveMode: "new_file",
  autoRevealOutput: false,
  encodingPreset: "fast",
  videoCrf: 18,
  audioBitrateKbps: 192,
  defaultImageFormat: "png",
  imageQuality: 90,
  defaultPreviewFormat: "mp4",
  preferLosslessRotate: true,
  autoCropBlackBars: true,
  moduleOrder: [],
  hiddenModules: [],
};

export const getSettings = (): Promise<AppSettings> =>
  invoke<AppSettings>("get_settings");

export const saveSettings = (
  nextSettings: AppSettings,
): Promise<AppSettings> =>
  invoke<AppSettings>("save_settings", { nextSettings });

export const resetSettings = (): Promise<AppSettings> =>
  invoke<AppSettings>("reset_settings");

/**
 * Returns the configured default output directory when set, otherwise falls back
 * to the source file's parent directory.
 */
export const resolveOutputDir = (
  settings: AppSettings,
  fallbackFilePath: string,
): string => {
  const custom = settings.defaultOutputDir.trim();
  if (custom) {
    return custom.replace(/[\\/]+$/, "");
  }
  return parentDir(fallbackFilePath);
};
