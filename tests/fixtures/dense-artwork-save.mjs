export function denseArtworkSave() {
  const sizes = [
    [128, 128],
    [192, 96],
    [96, 192],
    [20, 18],
  ];
  const scenes = sizes.map(([width, height], i) => ({
    id: `room-${i}`,
    name: `Room ${i}`,
    width,
    height,
    art: "",
    world: { x: 1800 * i, y: 0 },
    actors: [],
    blockout: {
      profile: "top-down",
      terrain: Array.from({ length: i === 3 ? 0 : 1155 }, (_, cell) => ({
        kind: "blocked",
        x: (cell * 3) % width,
        y: Math.floor((cell * 3) / width),
        width: 1,
        height: 1,
      })),
    },
  }));
  scenes[0].tileLayers = [16384, 8192, 4096].map((count, i) => {
    const id = ["ground", "detail", "overlay"][i];
    return {
      id,
      name: id,
      tiles: Array.from({ length: count }, (_, j) => ({
        tile: (j + Math.floor(j / 128)) % 2 ? "wall" : "floor",
        x: (j * (1 << i)) % 128,
        y: Math.floor((j * (1 << i)) / 128),
        width: 1,
        height: 1,
      })),
    };
  });
  return { version: 1, id: "artwork-save", name: "Artwork save", scenes };
}
