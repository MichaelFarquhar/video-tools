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
    icon: Layers,
    color: "cyan",
    component: CombineVideosTool,
  },
  {
    id: "extract-frames",
    icon: Images,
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
    id: "rotate",
    icon: RotateCw,
    color: "rose",
    component: RotateTool,
  },
];
