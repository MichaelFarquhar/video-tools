import type { CropRect, RotationAngle } from "../../lib/ffmpeg";

export type CropPreset =
  | "none"
  | "auto"
  | "16:9"
  | "9:16"
  | "4:3"
  | "1:1"
  | "4:5"
  | "21:9"
  | "custom";

export const ASPECT_RATIO_VALUES: Record<
  Exclude<CropPreset, "none" | "auto" | "custom">,
  readonly [number, number]
> = {
  "16:9": [16, 9],
  "9:16": [9, 16],
  "4:3": [4, 3],
  "1:1": [1, 1],
  "4:5": [4, 5],
  "21:9": [21, 9],
};

export const MIN_CROP_SIZE = 16;

function toEven(value: number): number {
  return Math.max(0, Math.floor(value / 2) * 2);
}

/**
 * Returns frame dimensions after applying rotation (flip does not swap axes).
 */
export function getOrientedDimensions(
  displayWidth: number,
  displayHeight: number,
  rotation: RotationAngle,
): { width: number; height: number } {
  if (rotation === "cw90" || rotation === "ccw90") {
    return { width: displayHeight, height: displayWidth };
  }
  return { width: displayWidth, height: displayHeight };
}

/**
 * Clamps a crop rectangle to fit inside `(frameWidth, frameHeight)` with even
 * dimensions of at least `MIN_CROP_SIZE`.
 */
export function clampCropRect(
  rect: CropRect,
  frameWidth: number,
  frameHeight: number,
): CropRect {
  const maxW = Math.max(MIN_CROP_SIZE, toEven(frameWidth));
  const maxH = Math.max(MIN_CROP_SIZE, toEven(frameHeight));

  const width = Math.min(maxW, Math.max(MIN_CROP_SIZE, toEven(rect.width)));
  const height = Math.min(maxH, Math.max(MIN_CROP_SIZE, toEven(rect.height)));

  const maxX = Math.max(0, frameWidth - width);
  const maxY = Math.max(0, frameHeight - height);

  const x = Math.min(maxX, Math.max(0, Math.round(rect.x)));
  const y = Math.min(maxY, Math.max(0, Math.round(rect.y)));

  return { width, height, x, y };
}

/**
 * Maps a crop rectangle from unrotated/unflipped source coordinates into
 * post-rotate + post-flip coordinates.
 */
export function transformSourceCrop(
  rect: CropRect,
  srcWidth: number,
  srcHeight: number,
  rotation: RotationAngle,
  flipHorizontal: boolean,
  flipVertical: boolean,
): CropRect {
  let x = rect.x;
  let y = rect.y;
  let w = rect.width;
  let h = rect.height;
  let fw = srcWidth;
  let fh = srcHeight;

  if (rotation === "cw90") {
    const nextX = srcHeight - (y + h);
    const nextY = x;
    x = nextX;
    y = nextY;
    [w, h] = [h, w];
    [fw, fh] = [srcHeight, srcWidth];
  } else if (rotation === "ccw90") {
    const nextX = y;
    const nextY = srcWidth - (x + w);
    x = nextX;
    y = nextY;
    [w, h] = [h, w];
    [fw, fh] = [srcHeight, srcWidth];
  } else if (rotation === "deg180") {
    x = srcWidth - (x + w);
    y = srcHeight - (y + h);
  }

  if (flipHorizontal) {
    x = fw - (x + w);
  }
  if (flipVertical) {
    y = fh - (y + h);
  }

  return clampCropRect({ width: w, height: h, x, y }, fw, fh);
}

/**
 * Computes the largest centered crop inside `(frameWidth, frameHeight)` that
 * matches `ratioW : ratioH`, rounded to even dimensions.
 */
export function computeAspectRatioCrop(
  frameWidth: number,
  frameHeight: number,
  ratioW: number,
  ratioH: number,
): CropRect {
  if (frameWidth < MIN_CROP_SIZE || frameHeight < MIN_CROP_SIZE) {
    return { width: frameWidth, height: frameHeight, x: 0, y: 0 };
  }

  const targetRatio = ratioW / ratioH;
  const currentRatio = frameWidth / frameHeight;

  let width: number;
  let height: number;
  if (currentRatio > targetRatio) {
    height = toEven(frameHeight);
    width = toEven(height * targetRatio);
  } else {
    width = toEven(frameWidth);
    height = toEven(width / targetRatio);
  }

  width = Math.min(toEven(frameWidth), Math.max(MIN_CROP_SIZE, width));
  height = Math.min(toEven(frameHeight), Math.max(MIN_CROP_SIZE, height));

  const x = Math.floor((frameWidth - width) / 2);
  const y = Math.floor((frameHeight - height) / 2);

  return clampCropRect({ width, height, x, y }, frameWidth, frameHeight);
}

/**
 * Returns true if the crop effectively covers the entire frame (within 2px).
 */
export function isFullFrameCrop(
  rect: CropRect,
  frameWidth: number,
  frameHeight: number,
): boolean {
  return (
    rect.x <= 1 &&
    rect.y <= 1 &&
    rect.width >= frameWidth - 2 &&
    rect.height >= frameHeight - 2
  );
}
