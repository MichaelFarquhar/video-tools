import { type PayloadAction, createSlice } from "@reduxjs/toolkit";
import type { VideoInfo } from "../../lib/ffmpeg";

export interface QueueItem {
  id: string;
  info: VideoInfo;
}

export interface CombineVideosState {
  items: QueueItem[];
  nextItemId: number;
}

const initialState: CombineVideosState = {
  items: [],
  nextItemId: 1,
};

const combineVideosSlice = createSlice({
  name: "combineVideos",
  initialState,
  reducers: {
    addItems(state, action: PayloadAction<VideoInfo[]>) {
      for (const info of action.payload) {
        state.items.push({ id: `clip-${state.nextItemId++}`, info });
      }
    },
    moveItem(state, action: PayloadAction<{ from: number; to: number }>) {
      const { from, to } = action.payload;
      if (from === to || to < 0 || to >= state.items.length) return;
      const [moved] = state.items.splice(from, 1);
      if (moved) {
        state.items.splice(to, 0, moved);
      }
    },
    removeItem(state, action: PayloadAction<string>) {
      state.items = state.items.filter((item) => item.id !== action.payload);
    },
    clearQueue(state) {
      state.items = [];
    },
  },
});

export const { addItems, moveItem, removeItem, clearQueue } =
  combineVideosSlice.actions;

export const combineVideosReducer = combineVideosSlice.reducer;
