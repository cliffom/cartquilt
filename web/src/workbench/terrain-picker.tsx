import type { ArtworkTerrainSet } from "../artwork-model.js";
import { GroupedChoice } from "./ui/grouped-choice.js";

export function TerrainPicker({
  sets,
  value,
  name,
  disabled,
  choose,
}: {
  sets: ArtworkTerrainSet[];
  value: string;
  name?: string;
  disabled: boolean;
  choose: (value: string) => void;
}) {
  return (
    <GroupedChoice
      label="Terrain brush"
      empty="Manual tiles"
      value={value}
      name={name}
      disabled={disabled}
      choose={choose}
      groups={sets.map((set) => ({
        id: set.id,
        label: set.name === set.packName ? set.name : `${set.name} · ${set.packName}`,
        items: set.colors.map((color, index) => ({ id: `${set.id}/${index + 1}`, name: color })),
      }))}
    />
  );
}
