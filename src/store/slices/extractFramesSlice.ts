import { type PayloadAction, createSlice } from "@reduxjs/toolkit";
import type { ImageFormat, VideoInfo } from "../../lib/ffmpeg";

export interface ExtractFramesState {
  video: VideoInfo | null;
  format: ImageFormat | null;
  columns: number;
  rows: number;
  tileWidth: number;
}

const initialState: ExtractFramesState = {
  video: null,
  format: null,
  columns: 4,
  rows: 4,
  tileWidth: 320,
};

const extractFramesSlice = createSlice({
  name: "extractFrames",
  initialState,
  reducers: {
    setVideo(state, action: PayloadAction<VideoInfo | null>) {
      state.video = action.payload;
    },
    setFormat(state, action: PayloadAction<ImageFormat>) {
      state.format = action.payload;
    },
    setColumns(state, action: PayloadAction<number>) {
      state.columns = action.payload;
    },
    setRows(state, action: PayloadAction<number>) {
      state.rows = action.payload;
    },
    setGridPreset(
      state,
      action: PayloadAction<{ columns: number; rows: number }>,
    ) {
      state.columns = action.payload.columns;
      state.rows = action.payload.rows;
    },
    setTileWidth(state, action: PayloadAction<number>) {
      state.tileWidth = action.payload;
    },
    clearExtractFrames(state) {
      state.video = null;
    },
  },
});

export const {
  setVideo: setExtractFramesVideo,
  setFormat: setExtractFramesFormat,
  setColumns: setExtractFramesColumns,
  setRows: setExtractFramesRows,
  setGridPreset: setExtractFramesGridPreset,
  setTileWidth: setExtractFramesTileWidth,
  clearExtractFrames,
} = extractFramesSlice.actions;

export const extractFramesReducer = extractFramesSlice.reducer;
