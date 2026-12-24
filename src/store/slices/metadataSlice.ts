import { type PayloadAction, createSlice } from "@reduxjs/toolkit";
import type {
  ChapterMetadata,
  MetadataEntry,
  StreamMetadata,
  VideoInfo,
  VideoMetadata,
} from "../../lib/ffmpeg";
import type { SaveMode } from "../../lib/settings";

export type MetadataTab = "container" | "streams" | "chapters";

export interface MetadataState {
  video: VideoInfo | null;
  sourceMeta: VideoMetadata | null;
  formatTags: MetadataEntry[];
  streams: StreamMetadata[];
  chapters: ChapterMetadata[];
  activeTab: MetadataTab;
  saveMode: SaveMode | null;
}

const initialState: MetadataState = {
  video: null,
  sourceMeta: null,
  formatTags: [],
  streams: [],
  chapters: [],
  activeTab: "container",
  saveMode: null,
};

function cloneMetadataDraft(meta: VideoMetadata) {
  return {
    formatTags: meta.formatTags.map((tag) => ({ ...tag })),
    streams: meta.streams.map((stream) => ({
      ...stream,
      tags: stream.tags.map((tag) => ({ ...tag })),
      dispositions: [...stream.dispositions],
    })),
    chapters: meta.chapters.map((chapter) => ({
      ...chapter,
      tags: chapter.tags.map((tag) => ({ ...tag })),
    })),
  };
}

const metadataSlice = createSlice({
  name: "metadata",
  initialState,
  reducers: {
    setVideo(state, action: PayloadAction<VideoInfo | null>) {
      state.video = action.payload;
    },
    setSourceMeta(state, action: PayloadAction<VideoMetadata | null>) {
      state.sourceMeta = action.payload;
      if (action.payload) {
        const draft = cloneMetadataDraft(action.payload);
        state.formatTags = draft.formatTags;
        state.streams = draft.streams;
        state.chapters = draft.chapters;
      } else {
        state.formatTags = [];
        state.streams = [];
        state.chapters = [];
      }
    },
    setFormatTags(state, action: PayloadAction<MetadataEntry[]>) {
      state.formatTags = action.payload;
    },
    setStreams(state, action: PayloadAction<StreamMetadata[]>) {
      state.streams = action.payload;
    },
    setChapters(state, action: PayloadAction<ChapterMetadata[]>) {
      state.chapters = action.payload;
    },
    resetDraft(state) {
      if (!state.sourceMeta) return;
      const draft = cloneMetadataDraft(state.sourceMeta);
      state.formatTags = draft.formatTags;
      state.streams = draft.streams;
      state.chapters = draft.chapters;
    },
    setActiveTab(state, action: PayloadAction<MetadataTab>) {
      state.activeTab = action.payload;
    },
    setSaveMode(state, action: PayloadAction<SaveMode>) {
      state.saveMode = action.payload;
    },
    clearMetadata(state) {
      state.video = null;
      state.sourceMeta = null;
      state.formatTags = [];
      state.streams = [];
      state.chapters = [];
    },
  },
});

export const {
  setVideo: setMetadataVideo,
  setSourceMeta: setMetadataSource,
  setFormatTags: setMetadataFormatTags,
  setStreams: setMetadataStreams,
  setChapters: setMetadataChapters,
  resetDraft: resetMetadataDraft,
  setActiveTab: setMetadataActiveTab,
  setSaveMode: setMetadataSaveMode,
  clearMetadata,
} = metadataSlice.actions;

export const metadataReducer = metadataSlice.reducer;
