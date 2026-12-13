// Keep the named-entry repair trial identical in the desktop study and Play scenarios.
export function pumpHouseEntry({ scenes }) {
  scenes.push({
    id: "pump-house",
    name: "Pump House",
    width: 16,
    height: 12,
    world: { x: 30, y: -98 },
    art: "",
    actors: [],
    entrances: [
      { id: "side", name: "Side door", x: 1, y: 1 },
      { id: "entrance-a", name: "Entrance A", x: 4, y: 5 },
    ],
    blockout: {
      profile: "top-down",
      terrain: [],
      elements: [
        {
          id: "spawn",
          kind: "player-spawn",
          label: "Landing",
          x: 2,
          y: 2,
          width: 1,
          height: 1,
        },
      ],
    },
    tileLayers: [{ id: "ground", name: "Ground", tiles: [] }],
  });
}
