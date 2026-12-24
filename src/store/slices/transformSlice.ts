import { type PayloadAction, createSlice } from "@reduxjs/toolkit";
import type {
  CropRect,
  RotationAngle,
  TransformAnalysis,
  VideoInfo,
} from "../../lib/ffmpeg";
import type { SaveMode } from "../../lib/settings";
import {
  ASPECT_RATIO_VALUES,
  type CropPreset,
  clampCropRect,
  computeAspectRatioCrop,
  getOrientedDimensions,
  transformSourceCrop,
} from "../../tools/transform/cropMath";

export type TransformTab = "rotate" | "flip" | "crop";

export interface TransformState {
  video: VideoInfo | null;
  analysis: TransformAnalysis | null;
  activeTab: TransformTab;
  rotation: RotationAngle;
  flipHorizontal: boolean;
  flipVertical: boolean;
  crop: CropRect | null;
  cropPreset: CropPreset;
  lossless: boolean | null;
  saveMode: SaveMode | null;
}

const initialState: TransformState = {
  video: null,
  analysis: null,
  activeTab: "rotate",
  rotation: "none",
  flipHorizontal: false,
  flipVertical: false,
  crop: null,
  cropPreset: "none",
  lossless: null,
  saveMode: null,
};

function syncCropAfterOrientationChange(state: TransformState) {
  const analysis = state.analysis;
  if (!analysis || state.cropPreset === "none") {
    state.crop = null;
    return;
  }

  const { width: fw, height: fh } = getOrientedDimensions(
    analysis.displayWidth,
    analysis.displayHeight,
    state.rotation,
  );

  if (state.cropPreset === "auto") {
    if (analysis.detectedCrop) {
      state.crop = transformSourceCrop(
        analysis.detectedCrop,
        analysis.displayWidth,
        analysis.displayHeight,
        state.rotation,
        state.flipHorizontal,
        state.flipVertical,
      );
    } else {
      state.crop = null;
      state.cropPreset = "none";
    }
    return;
  }

  if (state.cropPreset === "custom") {
    if (state.crop) {
      state.crop = clampCropRect(state.crop, fw, fh);
    }
    return;
  }

  const [rw, rh] = ASPECT_RATIO_VALUES[state.cropPreset];
  state.crop = computeAspectRatioCrop(fw, fh, rw, rh);
}

const transformSlice = createSlice({
  name: "transform",
  initialState,
  reducers: {
    setVideo(state, action: PayloadAction<VideoInfo | null>) {
      state.video = action.payload;
    },
    setAnalysis(state, action: PayloadAction<TransformAnalysis | null>) {
      state.analysis = action.payload;
    },
    setActiveTab(state, action: PayloadAction<TransformTab>) {
      state.activeTab = action.payload;
    },
    setRotation(state, action: PayloadAction<RotationAngle>) {
      state.rotation = action.payload;
      syncCropAfterOrientationChange(state);
    },
    setFlipHorizontal(state, action: PayloadAction<boolean>) {
      state.flipHorizontal = action.payload;
      syncCropAfterOrientationChange(state);
    },
    setFlipVertical(state, action: PayloadAction<boolean>) {
      state.flipVertical = action.payload;
      syncCropAfterOrientationChange(state);
    },
    setCropPreset(state, action: PayloadAction<CropPreset>) {
      const preset = action.payload;
      state.cropPreset = preset;
      const analysis = state.analysis;
      if (!analysis || preset === "none") {
        state.crop = null;
        return;
      }

      const { width: fw, height: fh } = getOrientedDimensions(
        analysis.displayWidth,
        analysis.displayHeight,
        state.rotation,
      );

      if (preset === "auto") {
        if (analysis.detectedCrop) {
          state.crop = transformSourceCrop(
            analysis.detectedCrop,
            analysis.displayWidth,
            analysis.displayHeight,
            state.rotation,
            state.flipHorizontal,
            state.flipVertical,
          );
        } else {
          state.crop = null;
          state.cropPreset = "none";
        }
        return;
      }

      if (preset === "custom") {
        state.crop = state.crop
          ? clampCropRect(state.crop, fw, fh)
          : { width: fw & ~1, height: fh & ~1, x: 0, y: 0 };
        return;
      }

      const [rw, rh] = ASPECT_RATIO_VALUES[preset];
      state.crop = computeAspectRatioCrop(fw, fh, rw, rh);
    },
    setCustomCrop(state, action: PayloadAction<CropRect | null>) {
      if (action.payload === null) {
        state.crop = null;
        state.cropPreset = "none";
        return;
      }
      const analysis = state.analysis;
      if (!analysis) {
        state.crop = action.payload;
        state.cropPreset = "custom";
        return;
      }
      const { width: fw, height: fh } = getOrientedDimensions(
        analysis.displayWidth,
        analysis.displayHeight,
        state.rotation,
      );
      state.crop = clampCropRect(action.payload, fw, fh);
      state.cropPreset = "custom";
    },
    setLossless(state, action: PayloadAction<boolean>) {
      state.lossless = action.payload;
    },
    setSaveMode(state, action: PayloadAction<SaveMode>) {
      state.saveMode = action.payload;
    },
    resetTransforms(state) {
      state.rotation = "none";
      state.flipHorizontal = false;
      state.flipVertical = false;
      state.crop = null;
      state.cropPreset = "none";
    },
    clearTransform(state) {
      state.video = null;
      state.analysis = null;
      state.rotation = "none";
      state.flipHorizontal = false;
      state.flipVertical = false;
      state.crop = null;
      state.cropPreset = "none";
    },
  },
});

export const {
  setVideo: setTransformVideo,
  setAnalysis: setTransformAnalysis,
  setActiveTab: setTransformActiveTab,
  setRotation: setTransformRotation,
  setFlipHorizontal,
  setFlipVertical,
  setCropPreset,
  setCustomCrop,
  setLossless: setTransformLossless,
  setSaveMode: setTransformSaveMode,
  resetTransforms,
  clearTransform,
} = transformSlice.actions;

export const transformReducer = transformSlice.reducer;
