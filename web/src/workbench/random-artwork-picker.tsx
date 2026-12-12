import { Check, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import {
  maxRandomArtworkChoices,
  maxRandomArtworkWeight,
  randomArtworkFootprint,
  type RandomArtworkChoice,
} from "../artwork-random.js";
import type { ArtworkAsset } from "../artwork-model.js";
import { ActionButton, AddActionButton, Disclosure } from "./ui/controls.js";
import { NumberField } from "./ui/fields.js";
import { PopoverChoice } from "./ui/popover-choice.js";
import { TooltipButton } from "./tooltip-button.js";
import { TileThumbnail, tileDisplayName } from "./tile-thumbnail.js";

export function RandomArtworkPicker({
  tiles,
  packLabels,
  active,
  disabled,
  applyBrush,
  versions,
}: {
  tiles: readonly ArtworkAsset[];
  packLabels: ReadonlyMap<string, string>;
  active?: readonly RandomArtworkChoice[];
  disabled: boolean;
  applyBrush: (choices: readonly RandomArtworkChoice[]) => void;
  versions?: ReadonlyMap<string, string>;
}) {
  const [choices, setChoices] = useState(active ?? []);
  const [selected, setSelected] = useState("");
  const helpId = useId();
  const tilePicker = useRef<HTMLButtonElement | HTMLSelectElement>(null);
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
  const labels = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const tile of tiles) {
    const pack = tile.packId && packLabels.get(tile.packId);
    const label = [tileDisplayName(tile), pack].filter(Boolean).join(" · ");
    labels.set(tile.id, label);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const nameOf = (id: string) => {
    const label = labels.get(id);
    if (!label) return "Unavailable tile";
    return counts.get(label) === 1 ? label : `${label} (${id})`;
  };
  const items = entries.map(({ id }) => ({ id, name: nameOf(id) }));
  const validSelection = items.some(({ id }) => id === selected) ? selected : "";
  const emptyLabel = items.length ? "Choose a tile or stamp" : "No compatible tiles";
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
        <div className="artwork-random-add">
          <PopoverChoice
            controlRef={tilePicker}
            label="Random brush tile"
            menuLabel="Random brush tiles"
            hideLabel
            items={items}
            value={validSelection}
            placeholder={emptyLabel}
            disabled={disabled}
            change={setSelected}
          />
          <AddActionButton
            aria-label="Add to random brush"
            disabled={disabled || !validSelection || choices.length === maxRandomArtworkChoices}
            onClick={() => {
              setChoices([...choices, { tile: validSelection, weight: 1 }]);
              setSelected("");
              tilePicker.current?.focus({ preventScroll: true });
            }}
          >
            Add
          </AddActionButton>
        </div>
        {choices.length > 0 && (
          <div className="artwork-random-columns" aria-hidden="true">
            <span>Tile</span>
            <span>Weight</span>
          </div>
        )}
        {choices.map((choice) => {
          const asset = tileById.get(choice.tile);
          const name = nameOf(choice.tile);
          return (
            <div className="artwork-random-row" key={choice.tile}>
              <div className="artwork-random-tile">
                <span className="artwork-random-thumbnail">
                  {asset && <TileThumbnail tile={asset} versions={versions} />}
                </span>
                <span className="artwork-random-name" title={name}>
                  {name}
                </span>
              </div>
              <NumberField
                label={`Weight for ${name}`}
                hideLabel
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
              <TooltipButton
                className="ui-action artwork-random-remove"
                data-variant="secondary"
                disabled={disabled}
                label={`Remove ${name} from random brush`}
                tooltip="Remove tile"
                onClick={() => {
                  setChoices(choices.filter((entry) => entry !== choice));
                  tilePicker.current?.focus({ preventScroll: true });
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
              </TooltipButton>
            </div>
          );
        })}
        <small id={helpId} role="status">
          {problem ?? "Higher weights are more common. Zero skips a tile."}
        </small>
        <ActionButton
          className={applied ? "artwork-random-applied" : undefined}
          variant={applied ? "plain" : "secondary"}
          icon={applied ? <Check size={14} aria-hidden="true" /> : undefined}
          disabled={disabled || !!problem}
          aria-disabled={applied || undefined}
          aria-describedby={helpId}
          onClick={() => {
            if (!applied) applyBrush(choices);
          }}
        >
          {applied ? "Random brush active" : "Use random brush"}
        </ActionButton>
      </div>
    </Disclosure>
  );
}
