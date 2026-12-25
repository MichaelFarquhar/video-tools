import { Channel, invoke } from "@tauri-apps/api/core";

export const VIDEO_EXTENSIONS = [
  "mp4",
  "mkv",
  "mov",
  "webm",
  "avi",
  "m4v",
  "ts",
  "m2ts",
  "flv",
  "wmv",
  "mpeg",
  "mpg",
] as const;

const VIDEO_EXTENSION_SET = new Set<string>(VIDEO_EXTENSIONS);

export interface FfmpegStatus {
  available: boolean;
  ffmpegVersion: string | null;
  ffprobeAvailable: boolean;
}

export interface VideoInfo {
  path: string;
  fileName: string;
  extension: string;
  sizeBytes: number;
  durationSecs: number | null;
  videoCodec: string | null;
  videoProfile: string | null;
  pixFmt: string | null;
  videoTimeBase: string | null;
  audioCodec: string | null;
  audioSampleRate: number | null;
  audioChannels: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  thumbnailDataUrl: string | null;
  probed: boolean;
}

export interface ProgressUpdate {
  percent: number | null;
  code: string;
  params?: Record<string, string | number | boolean | null> | null;
  speed?: string | null;
}

export type ProgressHandler = (update: ProgressUpdate) => void;

export interface OutputFileResult {
  outputPath: string;
  outputSizeBytes: number;
  elapsedMs: number;
}

export interface OverwritableOutputResult extends OutputFileResult {
  overwritten: boolean;
}

export type CombineMode = "lossless_copy" | "reencode";

export type CombineMismatch =
  | "video_codec"
  | "codec_profile"
  | "pixel_format"
  | "resolution"
  | "frame_rate"
  | "audio_codec"
  | "audio_sample_rate"
  | "audio_channels"
  | "timebase";

export type CombineReason =
  | { type: "need_two" }
  | { type: "same_container"; ext: string }
  | { type: "mixed_containers"; ext: string }
  | { type: "all_match"; ext: string; codecs: string }
  | { type: "mixed_match"; ext: string; codecs: string }
  | { type: "normalized_timebase"; ext: string; codecs: string }
  | { type: "reencode"; diffs: CombineMismatch[] };

export interface CombinePlan {
  outputExtension: string;
  mode: CombineMode;
  videoCodec: string | null;
  audioCodec: string | null;
  reason: CombineReason;
  totalInputBytes: number;
  totalDurationSecs: number | null;
}

export interface CombineResult extends OutputFileResult {
  mode: CombineMode;
}

export type ImageFormat = "png" | "jpg" | "webp";

export interface FrameExtractRequest {
  inputPath: string;
  outputPath: string;
  format: ImageFormat;
  columns?: number;
  rows?: number;
  maxWidth?: number;
}

export interface FrameExtractResult {
  outputPath: string;
  revealPath: string;
  frameCount: number;
  totalSizeBytes: number;
  elapsedMs: number;
}

export interface PreviewSegment {
  index: number;
  startSecs: number;
  durationSecs: number;
}

export interface PreviewPlan {
  segments: PreviewSegment[];
  totalDurationSecs: number;
  segmentCount: number;
  sourceDurationSecs: number;
}

export interface CreatePreviewRequest {
  inputPath: string;
  outputPath: string;
  totalDurationSecs: number;
  segmentDurationSecs: number;
  includeAudio: boolean;
}

export interface CreatePreviewResult extends OutputFileResult {
  segmentCount: number;
  previewDurationSecs: number;
}

export interface MetadataEntry {
  key: string;
  value: string;
}

export interface StreamMetadata {
  index: number;
  codecType: string;
  codecName: string | null;
  summary: string;
  isAttachedPic: boolean;
  tags: MetadataEntry[];
  dispositions: string[];
}

export interface ChapterMetadata {
  id: number;
  startSecs: number;
  endSecs: number;
  title: string;
  tags: MetadataEntry[];
}

export interface VideoMetadata {
  path: string;
  formatName: string;
  formatLongName: string | null;
  durationSecs: number | null;
  bitRate: number | null;
  formatTags: MetadataEntry[];
  streams: StreamMetadata[];
  chapters: ChapterMetadata[];
}

export interface StreamEdit {
  index: number;
  tags: MetadataEntry[];
  dispositions: string[];
}

export interface SaveMetadataRequest {
  inputPath: string;
  outputPath: string | null;
  overwrite: boolean;
  formatTags: MetadataEntry[];
  streams: StreamEdit[];
  chapters: ChapterMetadata[];
}

export type SaveMetadataResult = OverwritableOutputResult;

export type RotationAngle = "none" | "cw90" | "ccw90" | "deg180";

export interface CropRect {
  width: number;
  height: number;
  x: number;
  y: number;
}

export interface TransformOptions {
  rotation: RotationAngle;
  flipHorizontal: boolean;
  flipVertical: boolean;
  crop: CropRect | null;
}

export interface TransformAnalysis {
  displayWidth: number;
  displayHeight: number;
  existingRotation: number;
  isVertical: boolean;
  detectedCrop: CropRect | null;
  hasBlackBars: boolean;
  losslessSupported: boolean;
}

export interface TransformPreviewRequest extends TransformOptions {
  inputPath: string;
}

export interface TransformVideoRequest extends TransformOptions {
  inputPath: string;
  outputPath: string | null;
  overwrite: boolean;
  lossless: boolean;
}

export interface TransformVideoResult extends OverwritableOutputResult {
  outputWidth: number;
  outputHeight: number;
  lossless: boolean;
  rotated: boolean;
  flipped: boolean;
  cropped: boolean;
}

export interface ThumbnailAnalysis {
  hasMarkOfTheWeb: boolean;
  hasCoverArt: boolean;
  willApplyFaststart: boolean;
  explorerSoftWarning: boolean;
  posterDataUrl: string | null;
  posterTimestampSecs: number;
  extension: string;
  durationSecs: number | null;
}

export interface FixThumbnailsRequest {
  inputPath: string;
  outputPath?: string | null;
  overwrite: boolean;
}

export interface FixThumbnailsResult extends OverwritableOutputResult {
  strippedMarkOfTheWeb: boolean;
  appliedFaststart: boolean;
  replacedCoverArt: boolean;
}

const makeProgressChannel = (
  onProgress?: ProgressHandler,
): Channel<ProgressUpdate> => {
  const channel = new Channel<ProgressUpdate>();
  if (onProgress) {
    channel.onmessage = onProgress;
  }
  return channel;
};

export const checkFfmpeg = (): Promise<FfmpegStatus> =>
  invoke<FfmpegStatus>("check_ffmpeg");

export const probeVideos = (paths: string[]): Promise<VideoInfo[]> =>
  invoke<VideoInfo[]>("probe_videos", { paths });

export const planCombine = (videos: VideoInfo[]): Promise<CombinePlan> =>
  invoke<CombinePlan>("plan_combine", { videos });

export const combineVideos = (
  inputPaths: string[],
  outputPath: string,
  onProgress?: ProgressHandler,
): Promise<CombineResult> =>
  invoke<CombineResult>("combine_videos", {
    inputPaths,
    outputPath,
    onProgress: makeProgressChannel(onProgress),
  });

export const extractFrames = (
  request: FrameExtractRequest,
  onProgress?: ProgressHandler,
): Promise<FrameExtractResult> =>
  invoke<FrameExtractResult>("extract_frames", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });

export const planPreview = (
  sourceDurationSecs: number,
  totalDurationSecs: number,
  segmentDurationSecs: number,
): Promise<PreviewPlan> =>
  invoke<PreviewPlan>("plan_preview", {
    sourceDurationSecs,
    totalDurationSecs,
    segmentDurationSecs,
  });

export const createPreview = (
  request: CreatePreviewRequest,
  onProgress?: ProgressHandler,
): Promise<CreatePreviewResult> =>
  invoke<CreatePreviewResult>("create_preview", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });

export const readVideoMetadata = (path: string): Promise<VideoMetadata> =>
  invoke<VideoMetadata>("read_video_metadata", { path });

export const saveVideoMetadata = (
  request: SaveMetadataRequest,
  onProgress?: ProgressHandler,
): Promise<SaveMetadataResult> =>
  invoke<SaveMetadataResult>("save_video_metadata", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });

export const analyzeTransform = (
  inputPath: string,
): Promise<TransformAnalysis> =>
  invoke<TransformAnalysis>("analyze_transform", { inputPath });

export const previewTransformFrame = (
  request: TransformPreviewRequest,
): Promise<string> => invoke<string>("preview_transform_frame", { request });

export const transformVideo = (
  request: TransformVideoRequest,
  onProgress?: ProgressHandler,
): Promise<TransformVideoResult> =>
  invoke<TransformVideoResult>("transform_video", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });

export const analyzeThumbnails = (
  inputPath: string,
): Promise<ThumbnailAnalysis> =>
  invoke<ThumbnailAnalysis>("analyze_thumbnails", { inputPath });

export const fixThumbnails = (
  request: FixThumbnailsRequest,
  onProgress?: ProgressHandler,
): Promise<FixThumbnailsResult> =>
  invoke<FixThumbnailsResult>("fix_thumbnails", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });

const lastSeparatorIndex = (filePath: string): number =>
  Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/"));

const splitDuration = (
  seconds: number,
): { hrs: number; mins: number; secs: number } => ({
  hrs: Math.floor(seconds / 3600),
  mins: Math.floor((seconds % 3600) / 60),
  secs: seconds % 60,
});

const padClockUnit = (value: number): string =>
  String(value).padStart(2, "0");

const formatClock = (hrs: number, mm: string, ss: string): string =>
  hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;

export const isVideoPath = (path: string): boolean => {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return VIDEO_EXTENSION_SET.has(ext);
};

export const formatBytes = (bytes: number, locale?: string): string => {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** idx;
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  }).format(value);
  return `${formatted} ${units[idx]}`;
};

export const formatDuration = (seconds: number | null): string => {
  if (seconds == null || !Number.isFinite(seconds)) return "--:--";
  const { hrs, mins, secs } = splitDuration(Math.round(seconds));
  return formatClock(hrs, padClockUnit(mins), padClockUnit(secs));
};

export const formatTimestamp = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const { hrs, mins, secs } = splitDuration(seconds);
  return formatClock(hrs, padClockUnit(mins), secs.toFixed(1).padStart(4, "0"));
};

export const parentDir = (filePath: string): string => {
  const idx = lastSeparatorIndex(filePath);
  return idx > 0 ? filePath.slice(0, idx) : "";
};

export const fileStem = (filePath: string): string => {
  const sepIdx = lastSeparatorIndex(filePath);
  const name = sepIdx >= 0 ? filePath.slice(sepIdx + 1) : filePath;
  const dotIdx = name.lastIndexOf(".");
  return dotIdx > 0 ? name.slice(0, dotIdx) : name;
};
