import { type PayloadAction, createSlice } from "@reduxjs/toolkit";
import type { VideoInfo } from "../../lib/ffmpeg";
import type { PreviewFormat } from "../../lib/settings";

export interface PreviewCreatorState {
  video: VideoInfo | null;
  totalDurationSecs: number;
  segmentDurationSecs: number;
  outputFormat: PreviewFormat | null;
  includeAudio: boolean;
}

const initialState: PreviewCreatorState = {
  video: null,
  totalDurationSecs: 15,
  segmentDurationSecs: 3,
  outputFormat: null,
  includeAudio: true,
};

const previewCreatorSlice = createSlice({
  name: "previewCreator",
  initialState,
  reducers: {
    setVideo(state, action: PayloadAction<VideoInfo | null>) {
      state.video = action.payload;
    },
    setTotalDurationSecs(state, action: PayloadAction<number>) {
      state.totalDurationSecs = action.payload;
    },
    setSegmentDurationSecs(state, action: PayloadAction<number>) {
      state.segmentDurationSecs = action.payload;
    },
    setOutputFormat(state, action: PayloadAction<PreviewFormat>) {
      state.outputFormat = action.payload;
    },
    setIncludeAudio(state, action: PayloadAction<boolean>) {
      state.includeAudio = action.payload;
    },
    toggleIncludeAudio(state) {
      state.includeAudio = !state.includeAudio;
    },
    clearPreviewCreator(state) {
      state.video = null;
    },
  },
});

export const {
  setVideo: setPreviewCreatorVideo,
  setTotalDurationSecs: setPreviewTotalDurationSecs,
  setSegmentDurationSecs: setPreviewSegmentDurationSecs,
  setOutputFormat: setPreviewOutputFormat,
  setIncludeAudio: setPreviewIncludeAudio,
  toggleIncludeAudio: togglePreviewIncludeAudio,
  clearPreviewCreator,
} = previewCreatorSlice.actions;

export const previewCreatorReducer = previewCreatorSlice.reducer;
