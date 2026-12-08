# Video Tools

A lightweight desktop control panel for organizing, editing, and processing video files, built with **React**, **TypeScript**, and **Tauri v2 (Rust)**.

## Architecture

- **Rust-first processing**: Media inspection, FFmpeg/FFprobe execution, and filesystem operations run in the Rust backend (`src-tauri/src/`) off the UI thread.
- **Thin TypeScript UI**: React functional components handle tool selection, drag-and-drop workflows, and Tauri IPC.
- **Extensible tool menu**: Each tool is a self-contained module registered in `src/tools/registry.ts`, making it straightforward to add new video utilities to the control panel.

## Modules

### 1. Combine
Merge multiple video files into a single output file in any order:
- **Drag & drop** files from your file manager or browse via native file picker.
- **Drag to reorder** clips in the queue before combining.
- **Lossless stream copy** (`-c copy`) whenever inputs share compatible codecs, preserving original quality and keeping the output size equal to the sum of the inputs.
- **Automatic format/codec handling**: Keeps the existing container/codec standard when inputs match; automatically selects a compatible container (or re-encodes to a unified standard when codecs differ) for mixed inputs.

### 2. Frame Grabber
Capture still images and visual summaries from a video:
- **Single Frame**: Scrub with a live frame preview, quick jump presets, or exact timestamps.
- **Interval Sequence**: Extract frames every _N_ seconds into a destination folder.
- **Contact Sheet**: Generate a tiled grid (preset or custom columns × rows) evenly sampled across the video.
- **Flexible output**: Export as **PNG**, **JPG**, or **WebP** with configurable max width or tile width.

### 3. Preview Creator
Automatically stitch evenly distributed segments across a video into a compact highlight preview:
- **Customizable timing**: Configure total preview length and individual segment length with quick presets.
- **Timeline preview**: Visualize exact segment distribution and timestamps before exporting.
- **Output options**: Export to **MP4 (H.264)**, **MKV (H.264)**, or **WebM (VP9)** with optional audio inclusion.

### 4. Metadata
Inspect and edit video metadata without re-encoding:
- **Container tags**: View, edit, add, or remove format-level metadata tags.
- **Streams**: Edit per-stream metadata tags and dispositions.
- **Chapters**: Create, edit, and remove chapter markers.
- **Cover Art**: Inspect, replace, or remove embedded artwork.
- **Lossless save**: Write changes via stream copy either to a new file or by safely overwriting the original.

### 5. Rotate
Rotate videos and eliminate black bars from vertical footage:
- **Orientation controls**: Rotate 90° left, 90° right, 180°, or crop-only when black bars are detected.
- **Automatic black-bar removal**: Detects pillarbox/letterbox bars with FFmpeg `cropdetect` and crops them before rotating so vertical videos fill the frame cleanly.
- **Live preview**: Renders an accurate FFmpeg preview frame with exact output dimensions before saving.
- **Lossless or re-encode**: Uses instant lossless display-matrix rotation when no cropping is needed, or high-quality re-encoding when cropping/baking rotation into pixels.

## Prerequisites

- [Node.js](https://nodejs.org/) & [pnpm](https://pnpm.io/)
- [Rust](https://www.rust-lang.org/tools/install) (edition 2024)
- [FFmpeg](https://ffmpeg.org/) (`ffmpeg` and `ffprobe` available on `PATH`)

## Development

```bash
pnpm install
pnpm tauri dev
```

## Build

```bash
pnpm tauri build
```
