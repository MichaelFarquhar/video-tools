export const ROUTES = {
  home: "/",
  activity: "/activity",
  settings: "/settings",
  theme: "/theme",
  toolPattern: "/tools/:toolId",
} as const;

export function toolPath(toolId: string): string {
  return `/tools/${toolId}`;
}

export function parseToolId(location: string): string | null {
  const prefix = "/tools/";
  if (!location.startsWith(prefix)) return null;
  const rest = location.slice(prefix.length);
  const slashIndex = rest.indexOf("/");
  const id = slashIndex === -1 ? rest : rest.slice(0, slashIndex);
  return id || null;
}
