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

export interface CombineResult {
  outputPath: string;
  outputSizeBytes: number;
  mode: CombineMode;
  elapsedMs: number;
}

export type FrameExtractMode = "single" | "interval" | "contact_sheet";
export type ImageFormat = "png" | "jpg" | "webp";

export interface FrameExtractRequest {
  inputPath: string;
  mode: FrameExtractMode;
  outputPath: string;
  format: ImageFormat;
  timestampSecs?: number;
  intervalSecs?: number;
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
  mode: FrameExtractMode;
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

export interface ProgressUpdate {
  percent: number | null;
  code: string;
  params?: Record<string, string | number | boolean | null> | null;
  speed?: string | null;
}

export interface CreatePreviewResult {
  outputPath: string;
  outputSizeBytes: number;
  segmentCount: number;
  previewDurationSecs: number;
  elapsedMs: number;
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

export interface CoverArtInfo {
  streamIndex: number;
  codecName: string | null;
  width: number | null;
  height: number | null;
  dataUrl: string | null;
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
  coverArt: CoverArtInfo | null;
}

export type CoverArtAction =
  | { type: "keep" }
  | { type: "remove" }
  | { type: "replace"; imagePath: string };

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
  coverArt: CoverArtAction;
}

export interface SaveMetadataResult {
  outputPath: string;
  outputSizeBytes: number;
  overwritten: boolean;
  elapsedMs: number;
}

export type RotationAngle = "none" | "cw90" | "ccw90" | "deg180";

export interface CropRect {
  width: number;
  height: number;
  x: number;
  y: number;
}

export interface RotateAnalysis {
  displayWidth: number;
  displayHeight: number;
  existingRotation: number;
  isVertical: boolean;
  detectedCrop: CropRect | null;
  hasBlackBars: boolean;
  losslessSupported: boolean;
}

export interface RotatePreviewRequest {
  inputPath: string;
  rotation: RotationAngle;
  crop: CropRect | null;
}

export interface RotateVideoRequest {
  inputPath: string;
  outputPath: string | null;
  overwrite: boolean;
  rotation: RotationAngle;
  crop: CropRect | null;
  lossless: boolean;
}

export interface RotateVideoResult {
  outputPath: string;
  outputSizeBytes: number;
  outputWidth: number;
  outputHeight: number;
  lossless: boolean;
  blackBarsRemoved: boolean;
  overwritten: boolean;
  elapsedMs: number;
}

function makeProgressChannel(
  onProgress?: (update: ProgressUpdate) => void,
): Channel<ProgressUpdate> {
  const channel = new Channel<ProgressUpdate>();
  if (onProgress) {
    channel.onmessage = onProgress;
  }
  return channel;
}

export function checkFfmpeg(): Promise<FfmpegStatus> {
  return invoke<FfmpegStatus>("check_ffmpeg");
}

export function probeVideos(paths: string[]): Promise<VideoInfo[]> {
  return invoke<VideoInfo[]>("probe_videos", { paths });
}

export function planCombine(videos: VideoInfo[]): Promise<CombinePlan> {
  return invoke<CombinePlan>("plan_combine", { videos });
}

export function combineVideos(
  inputPaths: string[],
  outputPath: string,
  onProgress?: (update: ProgressUpdate) => void,
): Promise<CombineResult> {
  return invoke<CombineResult>("combine_videos", {
    inputPaths,
    outputPath,
    onProgress: makeProgressChannel(onProgress),
  });
}

export function previewFrame(
  inputPath: string,
  timestampSecs: number,
): Promise<string> {
  return invoke<string>("preview_frame", { inputPath, timestampSecs });
}

export function extractFrames(
  request: FrameExtractRequest,
  onProgress?: (update: ProgressUpdate) => void,
): Promise<FrameExtractResult> {
  return invoke<FrameExtractResult>("extract_frames", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });
}

export function planPreview(
  sourceDurationSecs: number,
  totalDurationSecs: number,
  segmentDurationSecs: number,
): Promise<PreviewPlan> {
  return invoke<PreviewPlan>("plan_preview", {
    sourceDurationSecs,
    totalDurationSecs,
    segmentDurationSecs,
  });
}

export function createPreview(
  request: CreatePreviewRequest,
  onProgress?: (update: ProgressUpdate) => void,
): Promise<CreatePreviewResult> {
  return invoke<CreatePreviewResult>("create_preview", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });
}

export function readVideoMetadata(path: string): Promise<VideoMetadata> {
  return invoke<VideoMetadata>("read_video_metadata", { path });
}

export function saveVideoMetadata(
  request: SaveMetadataRequest,
  onProgress?: (update: ProgressUpdate) => void,
): Promise<SaveMetadataResult> {
  return invoke<SaveMetadataResult>("save_video_metadata", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });
}

export function readImagePreview(path: string): Promise<string> {
  return invoke<string>("read_image_preview", { path });
}

export function analyzeRotation(inputPath: string): Promise<RotateAnalysis> {
  return invoke<RotateAnalysis>("analyze_rotation", { inputPath });
}

export function previewRotatedFrame(
  request: RotatePreviewRequest,
): Promise<string> {
  return invoke<string>("preview_rotated_frame", { request });
}

export function rotateVideo(
  request: RotateVideoRequest,
  onProgress?: (update: ProgressUpdate) => void,
): Promise<RotateVideoResult> {
  return invoke<RotateVideoResult>("rotate_video", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });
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

export interface FixThumbnailsResult {
  outputPath: string;
  outputSizeBytes: number;
  overwritten: boolean;
  strippedMarkOfTheWeb: boolean;
  appliedFaststart: boolean;
  replacedCoverArt: boolean;
  elapsedMs: number;
}

export function analyzeThumbnails(
  inputPath: string,
): Promise<ThumbnailAnalysis> {
  return invoke<ThumbnailAnalysis>("analyze_thumbnails", { inputPath });
}

export function fixThumbnails(
  request: FixThumbnailsRequest,
  onProgress?: (update: ProgressUpdate) => void,
): Promise<FixThumbnailsResult> {
  return invoke<FixThumbnailsResult>("fix_thumbnails", {
    request,
    onProgress: makeProgressChannel(onProgress),
  });
}

export function isVideoPath(path: string): boolean {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return (VIDEO_EXTENSIONS as readonly string[]).includes(ext);
}

export function formatBytes(bytes: number, locale?: string): string {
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
}

export function formatDuration(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds)) return "--:--";
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = secs.toFixed(1).padStart(4, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function parentDir(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/"));
  return idx > 0 ? filePath.slice(0, idx) : "";
}

export function fileStem(filePath: string): string {
  const sepIdx = Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/"));
  const name = sepIdx >= 0 ? filePath.slice(sepIdx + 1) : filePath;
  const dotIdx = name.lastIndexOf(".");
  return dotIdx > 0 ? name.slice(0, dotIdx) : name;
}
