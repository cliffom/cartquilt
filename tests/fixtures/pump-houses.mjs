// Expand a disposable Threadvale copy, retaining the first room's artwork and actor.
export function pumpHouses(project) {
  project.settings = {
    regions: [
      { id: "canal", name: "Canal" },
      { id: "lake", name: "Lake" },
    ],
    floors: [
      { id: "ground", name: "Ground" },
      { id: "upper", name: "Upper" },
    ],
  };
  project.scenes = Array.from({ length: 34 }, (_, index) => {
    const number = index + 1;
    return {
      ...structuredClone(project.scenes[0]),
      id: `pump-${number}`,
      name:
        number > 32
          ? "Pump House Annex"
          : [2, 22, 32].includes(number)
            ? `Pump House ${number}`
            : `Reservoir District Maintenance Building ${number}`,
      world: { x: (index % 6) * 248, y: Math.floor(index / 6) * 200 },
      options: { region: index % 2 ? "lake" : "canal", floor: index % 2 ? "upper" : "ground" },
    };
  });
}
