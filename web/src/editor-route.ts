export const sceneModes = [
  { id: "blockout", label: "Blockout" },
  { id: "tileLayers", label: "Artwork" },
  { id: "sprites", label: "Sprites" },
] as const;

export type SceneMode = (typeof sceneModes)[number]["id"];

export type EditorRoute =
  | { desk: "world"; sceneId?: string }
  | { desk: "scene"; sceneId: string; mode: SceneMode };

const modes = { blockout: "blockout", tileLayers: "artwork", sprites: "sprites" } as const;

export function projectRoot(pathname: string) {
  return pathname.match(/^\/projects\/[^/]+\//)?.[0] ?? "/";
}

export function projectPath(path: string) {
  return projectRoot(location.pathname) + path;
}

export function readEditorRoute({
  pathname,
  hash,
}: Pick<Location, "pathname" | "hash">): EditorRoute {
  const scene = pathname.slice(projectRoot(pathname).length).match(/^scenes\/([^/]+)\/?$/);
  if (scene) {
    let sceneId = scene[1];
    try {
      sceneId = decodeURIComponent(sceneId);
    } catch {
      // Leave malformed IDs to the same unavailable-scene handling as stale links.
    }
    const mode = hash === "#artwork" ? "tileLayers" : hash === "#sprites" ? "sprites" : "blockout";
    return { desk: "scene", sceneId, mode };
  }
  return { desk: "world", sceneId: new URLSearchParams(hash.slice(1)).get("scene") ?? undefined };
}

export function editorURL(root: string, route: EditorRoute) {
  if (route.desk === "scene")
    return `${root}scenes/${encodeURIComponent(route.sceneId)}/#${modes[route.mode]}`;
  return route.sceneId ? `${root}#scene=${encodeURIComponent(route.sceneId)}` : root;
}
