import type { ArtworkAsset } from "./artwork-model.js";
import type { Point } from "./model.js";
import { tiledStampPattern, type ScenePattern } from "./scene-area.js";

export const maxRandomArtworkChoices = 64;
export const maxRandomArtworkWeight = 1000;

export type RandomArtworkChoice = { tile: string; weight?: number };

export function randomArtworkFootprint(asset: ArtworkAsset) {
  return { width: asset.tiled?.width ?? 1, height: asset.tiled?.height ?? 1 };
}

export function randomArtworkPattern(
  choices: readonly RandomArtworkChoice[],
  library: ReadonlyMap<string, ArtworkAsset>,
) {
  if (choices.length < 2 || choices.length > maxRandomArtworkChoices)
    throw Error("Choose 2 to 64 tiles or stamps.");
  const seen = new Set<string>();
  let total = 0;
  let footprint: { width: number; height: number } | undefined;
  const variants: { upper: number; pattern: ScenePattern }[] = [];
  for (const { tile, weight = 1 } of choices) {
    if (seen.has(tile)) throw Error("Select each random brush tile only once.");
    seen.add(tile);
    if (!Number.isInteger(weight) || weight < 0 || weight > maxRandomArtworkWeight)
      throw Error("Enter whole-number weights from 0 to 1000.");
    const asset = library.get(tile);
    if (asset?.kind !== "tile") throw Error("A random brush tile is no longer available.");
    const size = randomArtworkFootprint(asset);
    if (footprint && (size.width !== footprint.width || size.height !== footprint.height))
      throw Error("Choose tiles or stamps with the same footprint.");
    footprint = size;
    if (weight === 0) continue;
    total += weight;
    const pattern: ScenePattern = asset.tiled
      ? tiledStampPattern(asset.tiled)
      : {
          target: "artwork",
          width: 1,
          height: 1,
          tiles: [{ tile, x: 0, y: 0, width: 1, height: 1 }],
        };
    variants.push({ upper: total, pattern });
  }
  if (!total || !footprint) throw Error("Give at least one choice a positive weight.");

  return {
    ...footprint,
    target: "artwork" as const,
    tiles: variants.flatMap(({ pattern }) => pattern.tiles),
    at(point: Point) {
      // Match the Go SplitMix64 draw and use the same high 32 bits.
      const packed = (BigInt(point.x) << 32n) | BigInt(point.y);
      let bits = BigInt.asUintN(64, packed + 0x9e3779b97f4a7c15n);
      bits = BigInt.asUintN(64, (bits ^ (bits >> 30n)) * 0xbf58476d1ce4e5b9n);
      bits = BigInt.asUintN(64, (bits ^ (bits >> 27n)) * 0x94d049bb133111ebn);
      const draw = Math.floor((Number((bits ^ (bits >> 31n)) >> 32n) * total) / 0x100000000);
      return (variants.find(({ upper }) => draw < upper) ?? variants[variants.length - 1]).pattern;
    },
  };
}

export type RandomArtworkPattern = ReturnType<typeof randomArtworkPattern>;
