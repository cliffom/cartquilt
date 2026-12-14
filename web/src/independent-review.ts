import type { Blockout } from "./blockout-model.js";
import { sameSceneLayer, type Scene, type Workspace, type SceneDocument } from "./model.js";
import { blockoutFrame, terrainFrame } from "./proposal-frame.js";

// A gesture (including Undo or Redo) replaces the working scene. Keep only
// local references for the lifetime of this presentation, never a draft payload.
export function blockoutReview(workspace: Workspace, saved: Scene, proposed: Blockout) {
  const { revision, project } = workspace.snapshot;
  const document = workspace.documents.get(saved.id);
  const working = document?.scene;
  const baseline = document?.baseline;
  const catalog = document?.tileCatalog;
  const dirty = workspace.dirtySceneIds;
  const history = document?.prepareBlockoutHistory(proposed);
  // Compare coverage and verify imported paint before acknowledging the preview.
  // Only the immutable inputs and verdict survive into the timed write check.
  const tiles =
    document && dirty.size === 1 && dirty.has(saved.id) && document.layerDirty("tileLayers")
      ? independentTiles(saved, document, proposed)
      : "blocked";
  return (current: Workspace) => {
    if (
      current !== workspace ||
      current.snapshot.project !== project ||
      current.snapshot.revision !== revision ||
      !document ||
      !working ||
      current.documents.get(saved.id) !== document ||
      document.scene !== working ||
      document.baseline !== baseline ||
      document.tileCatalog !== catalog ||
      !history?.current()
    )
      return "changed";
    const ids = current.dirtySceneIds;
    if (ids.size !== dirty.size || [...dirty].some((id) => !ids.has(id))) return "changed";
    if (!ids.size) return history.preserved ? "clean" : "history";
    if (
      ids.size !== 1 ||
      !ids.has(saved.id) ||
      current.layoutDirty ||
      current.detachedBlockouts.size ||
      !document.canResolveBlockout ||
      document.interruptedResolution ||
      document.pendingLayers.tileLayers ||
      document.resizeWriteId ||
      document.hasLayerChanges("blockout") ||
      document.hasActorChanges ||
      document.actorPositionInput ||
      !document.layerDirty("tileLayers")
    )
      return "blocked";
    if (tiles !== "independent") return tiles;
    return history.preserved ? "independent" : "history";
  };
}

function independentTiles(saved: Scene, document: SceneDocument, proposed: Blockout) {
  const { blockout, tileLayers } = saved;
  const { scene: working, baseline } = document;
  // Reject a retained ancestor after an external save and any movement
  // dependencies outside the terrain-only subset.
  if (
    saved.id !== working.id ||
    saved.id !== baseline.id ||
    !sameSceneLayer(baseline.tileLayers, tileLayers) ||
    !sameSceneLayer(baseline.blockout, blockout) ||
    proposed.profile !== blockout.profile ||
    proposed.profile === "logo" ||
    JSON.stringify(proposed.elements) !== JSON.stringify(blockout.elements) ||
    proposed.collisionOverrides?.length ||
    blockout.collisionOverrides?.length ||
    saved.actors.some((actor) => actor.footprint) ||
    working.tileLayers.length !== tileLayers.length
  )
    return "blocked";
  const effects = blockoutFrame(saved, proposed);
  if (!effects) return "blocked";
  let changed = false;
  for (const [index, layer] of working.tileLayers.entries()) {
    const original = tileLayers[index];
    if (
      layer.id !== original.id ||
      layer.name !== original.name ||
      layer.hidden !== original.hidden ||
      layer.locked !== original.locked ||
      layer.terrainPlacements?.length ||
      original.terrainPlacements?.length
    )
      return "blocked";
    // A freshly opened working copy is a deep clone. Compare stored rectangles
    // before allocating scene-sized buffers. Different splits can still paint
    // identical cells, so only the resolved frame can establish a change.
    if (
      layer.tiles === original.tiles ||
      (layer.tiles.length === original.tiles.length &&
        layer.tiles.every((tile, i) => {
          const other = original.tiles[i];
          return (
            tile.tile === other.tile &&
            tile.x === other.x &&
            tile.y === other.y &&
            tile.width === other.width &&
            tile.height === other.height
          );
        }))
    )
      continue;
    const art = terrainFrame(saved, layer);
    if (!art) continue;
    if (
      changed ||
      layer.hidden ||
      layer.locked ||
      art.regions.some((region) => effects.visibleParts(region).length)
    )
      return "blocked";
    // Only new coverage needs a live asset, just as in validateNewTileCoverage.
    // A loose file has no revision-bound hash. Leave that case guarded.
    for (const tile of layer.tiles) {
      if (
        tile.tile.startsWith("tile:") &&
        !document.hasCurrentTileImage(tile.tile) &&
        art.visibleParts(tile).length
      )
        return "assets";
    }
    changed = true;
  }
  return changed ? "independent" : "blocked";
}
