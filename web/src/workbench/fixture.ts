export type Material = "grass" | "earth" | "stone" | "water" | "wood" | "flower" | "empty";
export type Cell = { art: Material; solid: boolean };
export type Actor = { id: string; name: string; x: number; y: number };
export type PreviewScene = {
  id: string;
  name: string;
  width: number;
  height: number;
  cells: Cell[];
  actors: Actor[];
};
export const materials: Material[] = ["grass", "earth", "stone", "water", "wood", "flower"];
export const colors: Record<Material, string> = {
  grass: "#63885a",
  earth: "#8e694a",
  stone: "#666d70",
  water: "#547e92",
  wood: "#a68b56",
  flower: "#8aab65",
  empty: "#b6cfab",
};
function scene(id: string, name: string, shift: number): PreviewScene {
  const width = 48,
    height = 18;
  const cells = Array.from({ length: width * height }, (_, i): Cell => {
    const x = i % width,
      y = Math.floor(i / width);
    const level = 13 - (x > 12 && x < 19 ? 2 : x > 33 ? 1 : 0);
    if (x > 23 + shift && x < 29 + shift && y >= level)
      return { art: y === 17 ? "water" : "empty", solid: false };
    if (y === level) return { art: "grass", solid: true };
    if (y > level) return { art: (x + y) % 7 === 0 ? "stone" : "earth", solid: true };
    if (y === 8 && x >= 24 + shift && x <= 29 + shift) return { art: "wood", solid: true };
    if (y === level - 1 && x % 9 === 5) return { art: "flower", solid: false };
    return { art: "empty", solid: false };
  });
  return {
    id,
    name,
    width,
    height,
    cells,
    actors: [
      { id: `${id}-courier`, name: "Courier", x: 5, y: 11 },
      { id: `${id}-keeper`, name: "Keeper", x: 36, y: 10 },
    ],
  };
}
export const initialScenes = () => [
  scene("willow", "Willow Bank", 0),
  scene("sluice", "Sluice Walk", 2),
  scene("loom", "Loom Yard", -2),
];
export interface PreviewProjectSource {
  load(): PreviewScene[];
}
export const fixtureSource: PreviewProjectSource = { load: initialScenes };
