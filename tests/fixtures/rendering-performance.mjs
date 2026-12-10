export const crossingInputs = [236, 236, 120].map((ticks) => ({ direction: "right", ticks }));

// Extend the first-Play fixture with dense artwork and a repeatable eastbound crossing.
export function denseCrossing(project, roomCount = 3, size = 128) {
  const start = project.scenes[0];
  const roomId = (index) => (index === 0 ? start.id : `dense-room-${index}`);
  project.scenes = Array.from({ length: roomCount }, (_, index) => {
    const first = index === 0;
    const tiles = Array.from({ length: size * size }, (_, cell) => ({
      x: cell % size,
      y: Math.floor(cell / size),
      width: 1,
      height: 1,
      tile: cell % 2 === 0 ? "floor" : "doorway",
    }));
    return {
      ...start,
      id: roomId(index),
      name: first ? start.name : `Lock chamber ${index}`,
      width: size,
      height: size,
      world: { x: (index % 6) * 270, y: Math.floor(index / 6) * 250 },
      blockout: {
        profile: "top-down",
        terrain: [{ kind: "walkable", x: 0, y: 8, width: size, height: 1 }],
        elements: first ? [start.blockout.elements[0]] : [],
      },
      tileLayers: [
        { id: "floor", name: "Floor", tiles },
        {
          id: "trim",
          name: "Trim",
          tiles: tiles.map((tile) => ({ ...tile, tile: index % 2 ? "wall" : "rug" })),
        },
        {
          id: "hidden",
          hidden: true,
          name: "Hidden",
          tiles: [{ x: 0, y: 0, width: size, height: size, tile: "doorway" }],
        },
      ],
      entrances: first ? [] : [{ id: "west", name: "West gate", x: 2, y: 8, facing: "right" }],
      exits:
        index >= 2
          ? []
          : [
              {
                id: "east",
                name: "East gate",
                x: 32,
                y: 8,
                width: 1,
                height: 1,
                facing: "right",
                destination: { sceneId: roomId(index + 1), entranceId: "west" },
              },
            ],
    };
  });
}
