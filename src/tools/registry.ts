import { Crop, Film, ImagePlus, LayoutGrid, Layers, Tags } from "lucide-react";
import { CombineVideosTool } from "./combine-videos/CombineVideosTool/CombineVideosTool";
import { ExtractFramesTool } from "./extract-frames/ExtractFramesTool/ExtractFramesTool";
import { FixThumbnailsTool } from "./fix-thumbnails/FixThumbnailsTool/FixThumbnailsTool";
import { MetadataTool } from "./metadata/MetadataTool/MetadataTool";
import { PreviewCreatorTool } from "./preview-creator/PreviewCreatorTool/PreviewCreatorTool";
import { TransformTool } from "./transform/TransformTool/TransformTool";
import type { ToolDefinition } from "./types";

export const TOOLS: ToolDefinition[] = [
  {
    id: "combine-videos",
    icon: Layers,
    color: "cyan",
    component: CombineVideosTool,
  },
  {
    id: "extract-frames",
    icon: LayoutGrid,
    color: "orange",
    component: ExtractFramesTool,
  },
  {
    id: "preview-creator",
    icon: Film,
    color: "violet",
    component: PreviewCreatorTool,
  },
  {
    id: "metadata",
    icon: Tags,
    color: "emerald",
    component: MetadataTool,
  },
  {
    id: "transform",
    icon: Crop,
    color: "rose",
    component: TransformTool,
  },
  {
    id: "fix-thumbnails",
    icon: ImagePlus,
    color: "orange",
    component: FixThumbnailsTool,
  },
];
