import type { AppSettings } from "../lib/settings";
import { TOOLS } from "./registry";
import type { ToolDefinition, ToolId } from "./types";

export interface ModulePrefs {
  moduleOrder: string[];
  hiddenModules: string[];
}

const REGISTRY_IDS = TOOLS.map((tool) => tool.id);
const REGISTRY_ID_SET = new Set<string>(REGISTRY_IDS);

function isToolId(id: string): id is ToolId {
  return REGISTRY_ID_SET.has(id);
}

function migrateToolId(id: string): string {
  return id === "rotate" ? "transform" : id;
}

/**
 * Filters unknown ids, dedupes, and appends any registry tools missing from
 * the saved order (visible by default at the end).
 */
export function normalizeModulePrefs(
  settings: Pick<AppSettings, "moduleOrder" | "hiddenModules">,
): ModulePrefs {
  const seen = new Set<string>();
  const moduleOrder: string[] = [];

  for (const rawId of settings.moduleOrder) {
    const id = migrateToolId(rawId);
    if (!isToolId(id) || seen.has(id)) continue;
    seen.add(id);
    moduleOrder.push(id);
  }

  for (const id of REGISTRY_IDS) {
    if (seen.has(id)) continue;
    seen.add(id);
    moduleOrder.push(id);
  }

  const hiddenModules = settings.hiddenModules
    .map(migrateToolId)
    .filter((id, index, all) => isToolId(id) && all.indexOf(id) === index);

  return { moduleOrder, hiddenModules };
}

export function getOrderedTools(
  settings: Pick<AppSettings, "moduleOrder" | "hiddenModules">,
): ToolDefinition[] {
  const { moduleOrder } = normalizeModulePrefs(settings);
  const byId = new Map(TOOLS.map((tool) => [tool.id, tool]));
  return moduleOrder
    .map((id) => byId.get(id as ToolId))
    .filter((tool): tool is ToolDefinition => tool != null);
}

export function getVisibleTools(
  settings: Pick<AppSettings, "moduleOrder" | "hiddenModules">,
): ToolDefinition[] {
  const { hiddenModules } = normalizeModulePrefs(settings);
  const hidden = new Set(hiddenModules);
  return getOrderedTools(settings).filter((tool) => !hidden.has(tool.id));
}
