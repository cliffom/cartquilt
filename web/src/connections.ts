import { el, positionTileArea } from "./dom.js";
import { tileArea } from "./grid-geometry.js";
import type { Scene } from "./model.js";

export function sceneConnections(project: { scenes: readonly Scene[] }) {
  const scenes = new Map(project.scenes.map((scene) => [scene.id, scene]));
  return project.scenes.flatMap((source) =>
    (source.exits ?? []).flatMap((exit) => {
      const target = scenes.get(exit.destination.sceneId);
      const entrance = target?.entrances.find((entry) => entry.id === exit.destination.entranceId);
      return target && entrance ? [{ source, exit, target, entrance }] : [];
    }),
  );
}

export function connectionLabel(link: ReturnType<typeof sceneConnections>[number]) {
  return `${link.source.name} · ${link.exit.name} → ${link.target.name} · ${link.entrance.name}`;
}

export function drawConnectionMarkers(art: HTMLElement, scene: Scene) {
  for (const [kind, points] of [
    ["entrance", scene.entrances],
    ["exit", scene.exits],
  ] as const) {
    for (const point of points) {
      const node = el("span", `scene-marker scene-marker-${kind} scene-marker-preview`);
      node.setAttribute("aria-hidden", "true");
      positionTileArea(node, "width" in point ? point : tileArea(point), scene);
      art.append(node);
    }
  }
}
