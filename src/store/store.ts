import { configureStore } from "@reduxjs/toolkit";
import { combineVideosReducer } from "./slices/combineVideosSlice";
import { extractFramesReducer } from "./slices/extractFramesSlice";
import { fixThumbnailsReducer } from "./slices/fixThumbnailsSlice";
import { metadataReducer } from "./slices/metadataSlice";
import { previewCreatorReducer } from "./slices/previewCreatorSlice";
import { transformReducer } from "./slices/transformSlice";

export const store = configureStore({
  reducer: {
    combineVideos: combineVideosReducer,
    extractFrames: extractFramesReducer,
    previewCreator: previewCreatorReducer,
    metadata: metadataReducer,
    transform: transformReducer,
    fixThumbnails: fixThumbnailsReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
