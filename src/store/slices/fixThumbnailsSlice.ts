import { type PayloadAction, createSlice } from "@reduxjs/toolkit";
import type { ThumbnailAnalysis, VideoInfo } from "../../lib/ffmpeg";
import type { SaveMode } from "../../lib/settings";

export interface FixThumbnailsState {
  video: VideoInfo | null;
  analysis: ThumbnailAnalysis | null;
  saveMode: SaveMode | null;
}

const initialState: FixThumbnailsState = {
  video: null,
  analysis: null,
  saveMode: null,
};

const fixThumbnailsSlice = createSlice({
  name: "fixThumbnails",
  initialState,
  reducers: {
    setVideo(state, action: PayloadAction<VideoInfo | null>) {
      state.video = action.payload;
    },
    setAnalysis(state, action: PayloadAction<ThumbnailAnalysis | null>) {
      state.analysis = action.payload;
    },
    setSaveMode(state, action: PayloadAction<SaveMode>) {
      state.saveMode = action.payload;
    },
    clearFixThumbnails(state) {
      state.video = null;
      state.analysis = null;
    },
  },
});

export const {
  setVideo: setFixThumbnailsVideo,
  setAnalysis: setFixThumbnailsAnalysis,
  setSaveMode: setFixThumbnailsSaveMode,
  clearFixThumbnails,
} = fixThumbnailsSlice.actions;

export const fixThumbnailsReducer = fixThumbnailsSlice.reducer;
