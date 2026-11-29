import type { Cell, Material, PreviewScene } from "./fixture.js";
export type Paint = {
  layer: "Artwork" | "Geometry";
  material: Material;
  solid: boolean;
  erase: boolean;
};
export function paintCells(
  scene: PreviewScene,
  indices: Iterable<number>,
  paint: Paint,
): PreviewScene {
  const mask = new Set(indices);
  let changed = false;
  const cells = scene.cells.map((cell, i): Cell => {
    if (!mask.has(i)) return cell;
    const next =
      paint.layer === "Geometry"
        ? { ...cell, solid: !paint.erase && paint.solid }
        : { ...cell, art: paint.erase ? "empty" : paint.material };
    if (cell.art === next.art && cell.solid === next.solid) return cell;
    changed = true;
    return next;
  });
  return changed ? { ...scene, cells } : scene;
}
export function flood(scene: PreviewScene, index: number, layer: Paint["layer"]): number[] {
  const origin = scene.cells[index];
  if (!origin) return [];
  const key = layer === "Artwork" ? "art" : "solid";
  const found = new Set<number>();
  const stack = [index];
  while (stack.length) {
    const i = stack.pop();
    if (i === undefined || found.has(i) || scene.cells[i]?.[key] !== origin[key]) continue;
    found.add(i);
    const x = i % scene.width;
    if (x > 0) stack.push(i - 1);
    if (x < scene.width - 1) stack.push(i + 1);
    if (i >= scene.width) stack.push(i - scene.width);
    if (i + scene.width < scene.cells.length) stack.push(i + scene.width);
  }
  return [...found];
}
export function moveActor(scene: PreviewScene, id: string, x: number, y: number): PreviewScene {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return scene;
  const nextX = Math.max(0, Math.min(scene.width - 2, Math.round(x))),
    nextY = Math.max(0, Math.min(scene.height - 2, Math.round(y)));
  const actor = scene.actors.find((a) => a.id === id);
  if (!actor || (actor.x === nextX && actor.y === nextY)) return scene;
  return {
    ...scene,
    actors: scene.actors.map((a) => (a.id === id ? { ...a, x: nextX, y: nextY } : a)),
  };
}
