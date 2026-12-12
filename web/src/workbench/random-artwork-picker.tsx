import { useId, useState } from "react";
import {
  maxRandomArtworkChoices,
  maxRandomArtworkWeight,
  randomArtworkFootprint,
  type RandomArtworkChoice,
} from "../artwork-random.js";
import type { ArtworkAsset } from "../artwork-model.js";
import { ActionButton, Disclosure } from "./ui/controls.js";
import { Choice, NumberField } from "./ui/fields.js";
import { TileThumbnail, tileDisplayName } from "./tile-thumbnail.js";

export function RandomArtworkPicker({
  tiles,
  active,
  disabled,
  applyBrush,
  versions,
}: {
  tiles: readonly ArtworkAsset[];
  active?: readonly RandomArtworkChoice[];
  disabled: boolean;
  applyBrush: (choices: readonly RandomArtworkChoice[]) => void;
  versions?: ReadonlyMap<string, string>;
}) {
  const [choices, setChoices] = useState(active ?? []);
  const [selected, setSelected] = useState("");
  const helpId = useId();
  const tileById = new Map(tiles.map((tile) => [tile.id, tile]));
  const firstTile = choices.map(({ tile }) => tileById.get(tile)).find(Boolean);
  const footprint = firstTile && randomArtworkFootprint(firstTile);
  const entries = tiles.filter((tile) => {
    const size = randomArtworkFootprint(tile);
    return (
      !choices.some((choice) => choice.tile === tile.id) &&
      (!footprint || (size.width === footprint.width && size.height === footprint.height))
    );
  });
  const nameOf = (tile: ArtworkAsset) =>
    [tileDisplayName(tile), tile.packName].filter(Boolean).join(" · ");
  const items = entries.map((tile) => ({ id: tile.id, name: nameOf(tile) }));
  const validSelection = entries.some(({ id }) => id === selected) ? selected : "";
  const invalidWeight = ({ weight = 1 }: RandomArtworkChoice) =>
    !Number.isInteger(weight) || weight < 0 || weight > maxRandomArtworkWeight;
  const problem = choices.some(({ tile }) => !tileById.has(tile))
    ? "Remove unavailable tiles."
    : choices.some(invalidWeight)
      ? "Enter whole-number weights from 0 to 1000."
      : choices.length < 2
        ? "Choose at least two tiles or stamps of the same size."
        : choices.every(({ weight }) => weight === 0)
          ? "Give at least one tile a positive weight."
          : undefined;
  const applied = active === choices;

  return (
    <Disclosure className="artwork-random-picker" label="Random brush">
      <div className="artwork-random-fields">
        <Choice
          label="Random brush tile"
          items={items}
          value={validSelection}
          empty={items.length ? "Choose a tile or stamp" : "No compatible tiles available"}
          disabled={disabled || choices.length === maxRandomArtworkChoices}
          change={setSelected}
        />
        <ActionButton
          disabled={disabled || !validSelection || choices.length === maxRandomArtworkChoices}
          onClick={() => {
            setChoices([...choices, { tile: validSelection, weight: 1 }]);
            setSelected("");
          }}
        >
          Add to random brush
        </ActionButton>
        {choices.map((choice) => {
          const asset = tileById.get(choice.tile);
          const name = asset ? nameOf(asset) : "Unavailable tile";
          return (
            <div className="artwork-random-row" key={choice.tile}>
              {asset && <TileThumbnail tile={asset} versions={versions} />}
              <NumberField
                label={`Weight for ${name}`}
                value={choice.weight ?? 1}
                max={maxRandomArtworkWeight}
                disabled={disabled}
                aria-invalid={invalidWeight(choice)}
                aria-describedby={helpId}
                change={(weight) =>
                  setChoices(
                    choices.map((entry) => (entry === choice ? { ...entry, weight } : entry)),
                  )
                }
              />
              <ActionButton
                disabled={disabled}
                aria-label={`Remove ${name} from random brush`}
                onClick={() => setChoices(choices.filter((entry) => entry !== choice))}
              >
                Remove
              </ActionButton>
            </div>
          );
        })}
        <small id={helpId} role="status">
          {problem ?? "Zero excludes a tile. Higher weights make a tile more common."}
        </small>
        <ActionButton
          disabled={disabled || !!problem || applied}
          aria-describedby={helpId}
          onClick={() => applyBrush(choices)}
        >
          {applied ? "Random brush active" : "Use random brush"}
        </ActionButton>
      </div>
    </Disclosure>
  );
}
