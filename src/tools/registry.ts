import { Film, Images, Layers, RotateCw, Tags } from "lucide-react";
import { CombineVideosTool } from "./combine-videos/CombineVideosTool/CombineVideosTool";
import { ExtractFramesTool } from "./extract-frames/ExtractFramesTool/ExtractFramesTool";
import { MetadataTool } from "./metadata/MetadataTool/MetadataTool";
import { PreviewCreatorTool } from "./preview-creator/PreviewCreatorTool/PreviewCreatorTool";
import { RotateTool } from "./rotate/RotateTool/RotateTool";
import type { ToolDefinition } from "./types";

export const TOOLS: ToolDefinition[] = [
  {
    id: "combine-videos",
    name: "Combine",
    tagline: "Merge & stitch",
    description:
      "Merge multiple clips in order with lossless stream copy when formats match.",
    icon: Layers,
    color: "cyan",
    highlights: ["Lossless Copy", "Auto-Standardize", "Drag Reorder"],
    component: CombineVideosTool,
  },
  {
    id: "extract-frames",
    name: "Frame Grabber",
    tagline: "Stills & sheets",
    description:
      "Capture full-resolution still frames, interval sequences, or tiled contact sheets.",
    icon: Images,
    color: "orange",
    highlights: ["Single Frame", "Interval Dump", "Contact Sheet"],
    component: ExtractFramesTool,
  },
  {
    id: "preview-creator",
    name: "Preview Creator",
    tagline: "Auto highlight reel",
    description:
      "Automatically stitch evenly distributed video segments into a short preview clip.",
    icon: Film,
    color: "violet",
    highlights: ["Custom Length", "Even Segments", "Timeline Preview"],
    component: PreviewCreatorTool,
  },
  {
    id: "metadata",
    name: "Metadata",
    tagline: "Tags, streams & art",
    description:
      "Inspect and edit container tags, stream metadata, chapters, and embedded cover art.",
    icon: Tags,
    color: "emerald",
    highlights: ["Container Tags", "Streams & Chapters", "Cover Art"],
    component: MetadataTool,
  },
  {
    id: "rotate",
    name: "Rotate Vertical",
    tagline: "Fix orientation",
    description:
      "Rotate videos 90° or 180° and automatically remove black bars from vertical footage.",
    icon: RotateCw,
    color: "rose",
    highlights: ["Auto-Crop Bars", "Live Preview", "Lossless Option"],
    component: RotateTool,
  },
];
