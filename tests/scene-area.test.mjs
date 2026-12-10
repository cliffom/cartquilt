import { test } from "node:test";
import assert from "node:assert/strict";
import { SceneDocument, Workspace, decode } from "../.local/test-js/model.js";
import {
  areaCells,
  contiguousCells,
  copyArea,
  terrainTarget,
  tiledStampPattern,
} from "../.local/test-js/scene-area.js";
import { decodeArtworkAssets } from "../.local/test-js/artwork-model.js";
import { paintedSelection } from "../.local/test-js/grid-geometry.js";

const r = (x, y, width = 1, height = 1) => ({ x, y, width, height });
function project() {
  return decode({
    revision: "a".repeat(64),
    project: {
      id: "room",
      version: 1,
      name: "Room",
      scenes: [
        {
          id: "quay",
          art: "",
          name: "Quay",
          world: { x: 0, y: 0 },
          width: 5,
          height: 4,
          actors: [],
          tileLayers: [
            {
              id: "base",
              name: "Ground",
              locked: true,
              tiles: [{ tile: "floor", ...r(0, 0, 5, 4) }],
            },
            {
              id: "door",
              name: "Door",
              tiles: [
                { tile: "wall", ...r(4, 0) },
                { tile: "wall", ...r(0, 1) },
                { tile: "rug", ...r(2, 1) },
              ],
            },
          ],
          blockout: {
            profile: "platformer",
            terrain: [{ kind: "water", ...r(1, 1, 2, 1) }],
            collisionOverrides: [{ kind: "blocked", ...r(1, 1) }],
          },
        },
      ],
    },
  });
}
test("contiguous fill obeys connectivity, holes, marquee bounds and the authored target", () => {
  const doc = new SceneDocument(project().project.scenes[0]);
  assert.deepEqual([...contiguousCells(doc.scene, "door", { x: 4, y: 0 })], [4]);
  assert.deepEqual([...contiguousCells(doc.scene, "door", { x: 1, y: 1 }, r(0, 1, 3, 1))], [6]);
  assert.deepEqual([...contiguousCells(doc.scene, "door", { x: 4, y: 1 }, r(0, 1, 3, 1))], []);
  const old = doc.scene;
  const cells = contiguousCells(doc.scene, terrainTarget, { x: 1, y: 1 });
  doc.paintBlockout(cells, "water");
  assert.equal(doc.scene, old);
  assert.equal(doc.hasDraftHistory("undo"), false);
  doc.paintBlockout(cells, "blocked");
  assert.deepEqual(doc.scene.blockout.collisionOverrides, old.blockout.collisionOverrides);
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.blockout, old.blockout);
});
test("moving, copying and clearing sparse terrain and tiles are atomic and target-specific", () => {
  const w = new Workspace(project()),
    doc = w.documentFor("quay");
  const start = doc.scene;
  const source = r(0, 1, 3, 1);
  const motif = copyArea(doc.scene, "door", source);
  assert.deepEqual(
    motif.tiles.map((t) => [t.tile, t.x]),
    [
      ["wall", 0],
      ["rug", 2],
    ],
  );
  for (const [id, position, error] of [
    ["door", { x: 2, y: 1 }, /contains painted/],
    ["door", { x: 3, y: 3 }, /inside/],
    [terrainTarget, { x: 0, y: 0 }, /matching/],
    ["base", { x: 0, y: 0 }, /unlock/],
  ]) {
    assert.throws(() => doc.placePattern(id, motif, position, id === "base"), error);
    assert.equal(doc.scene, start);
  }
  doc.paintTiles("door", undefined, areaCells(source, 5));
  doc.placePattern("door", motif, { x: 1, y: 3 }, false);
  assert.equal(doc.sampleTile("door", { x: 2, y: 3 }), undefined);
  assert.equal(doc.sampleTile("base", { x: 2, y: 3 }), "floor");
  doc.restoreDraft("undo");
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.tileLayers, start.tileLayers);
  const from = r(1, 1, 2, 1),
    to = { x: 2, y: 1 };
  assert.ok(doc.moveArea(terrainTarget, from, to));
  w.tileAreaSelections.set("quay", { layerId: terrainTarget, area: { ...from, ...to } });
  w.restoreSceneDraft("quay", "undo");
  assert.deepEqual(w.tileAreaSelections.get("quay").area, from);
  w.restoreSceneDraft("quay", "redo");
  assert.deepEqual(w.tileAreaSelections.get("quay").area, { ...from, ...to });
  assert.deepEqual(doc.scene.blockout.collisionOverrides, start.blockout.collisionOverrides);
  assert.deepEqual(doc.scene.tileLayers, start.tileLayers);
});
test("a painted marquee moves and pastes through gaps without touching their terrain", () => {
  const scene = project().project.scenes[0];
  const doc = new SceneDocument({
    ...scene,
    blockout: {
      ...scene.blockout,
      terrain: [
        { kind: "water", ...r(0, 0) },
        { kind: "blocked", ...r(2, 0) },
      ],
    },
  });
  const selected = paintedSelection(r(0, 0, 4, 1), doc.scene.blockout.terrain);
  assert.deepEqual([...areaCells(selected, 5)], [0, 2]);
  doc.paintBlockout(new Set([1, 6, 11]), "walkable");
  const pattern = copyArea(doc.scene, terrainTarget, selected);
  assert.deepEqual(
    pattern.tiles.map((tile) => tile.tile),
    ["water", "blocked"],
  );
  assert.equal(contiguousCells(doc.scene, terrainTarget, { x: 1, y: 0 }, selected).size, 0);
  const before = doc.scene.blockout;
  doc.moveArea(terrainTarget, selected, { x: 0, y: 1 });
  doc.placePattern(terrainTarget, pattern, { x: 0, y: 2 }, false);
  for (const y of [0, 1, 2]) {
    const row = copyArea(doc.scene, terrainTarget, r(0, y, 3, 1)).tiles;
    assert.equal(row.find((piece) => piece.x === 1)?.tile, "walkable");
    assert.equal(row.find((piece) => piece.x === 0)?.tile, y ? "water" : undefined);
    assert.equal(row.find((piece) => piece.x === 2)?.tile, y ? "blocked" : undefined);
  }
  assert.throws(() => doc.placePattern(terrainTarget, pattern, { x: 0, y: 1 }, false), /painted/);
  doc.restoreDraft("undo");
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.blockout, before);
});
test("terrain pattern exceeding the region limit leaves scene and history untouched", () => {
  const doc = new SceneDocument({ ...project().project.scenes[0], width: 130, height: 130 });
  const original = doc.scene;
  const tiles = Array.from({ length: 4097 }, (_, i) => ({
    tile: "water",
    ...r((i % 65) * 2, Math.floor(i / 65) * 2),
  }));
  assert.throws(
    () =>
      doc.placePattern(
        terrainTarget,
        { target: "terrain", width: 130, height: 130, tiles },
        { x: 0, y: 0 },
        true,
      ),
    /terrain list/,
  );
  assert.equal(doc.scene, original);
  assert.equal(doc.hasDraftHistory("undo"), false);
});
test("asset and layer contracts accept legacy data and validate optional geometry", () => {
  const asset = { kind: "tile", id: "floor", name: "Floor", width: 8, height: 8 };
  const withSource = { ...asset, packId: "import-a", packName: "Quay", sourceCell: { x: 1, y: 2 } };
  assert.deepEqual(
    decodeArtworkAssets([asset, withSource, { ...withSource, sourceCell: { x: -1, y: 0 } }]),
    [asset, withSource],
  );
  const tiled = { ...asset, tiled: { id: 0, width: 2, height: 1, cells: ["floor", "wall"] } };
  assert.deepEqual(
    decodeArtworkAssets([
      tiled,
      { ...tiled, tiled: { ...tiled.tiled, probability: 0 } },
      { ...tiled, tiled: { ...tiled.tiled, id: -1 } },
      { ...tiled, tiled: { ...tiled.tiled, cells: ["floor"] } },
      { ...tiled, tiled: { ...tiled.tiled, probability: Infinity } },
      { ...tiled, tiled: { ...tiled.tiled, probability: -0.5 } },
    ]),
    [tiled, { ...tiled, tiled: { ...tiled.tiled, probability: 0 } }],
  );
  const data = project();
  data.project.scenes[0].tileLayers[0].locked = "yes";
  assert.throws(() => decode(data), /Invalid tile layer/);
});

test("a rectangular Tiled stamp keeps all six cells in order and undoes together", () => {
  const doc = new SceneDocument(project().project.scenes[0]);
  const before = doc.scene.tileLayers;
  const cells = ["floor", "wall", "doorway", "rug", "wall", "floor"];
  const stamp = tiledStampPattern({ id: 42, width: 2, height: 3, cells });
  doc.placePattern("door", stamp, { x: 1, y: 1 }, true);
  assert.deepEqual(doc.scene.tileLayers[1].tiles.slice(-6), [
    { tile: "floor", ...r(1, 1) },
    { tile: "wall", ...r(2, 1) },
    { tile: "doorway", ...r(1, 2) },
    { tile: "rug", ...r(2, 2) },
    { tile: "wall", ...r(1, 3) },
    { tile: "floor", ...r(2, 3) },
  ]);
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.tileLayers, before);
});

test("the terrain contract preserves complete stamps and rejects stale or malformed identity", () => {
  const data = project();
  const cells = Array.from({ length: 4 }, (_, i) => `tile:asset-${String(i).repeat(32)}`);
  const stamp = { id: 0, width: 2, height: 2, cells };
  const packId = `import-${"a".repeat(32)}`;
  const setId = `${packId}-terrain-1`;
  const pack = {
    id: packId,
    name: "Test tiles",
    assets: cells.map((id, i) => ({ id, ...(i === 0 && { tiled: stamp }) })),
    terrainSets: [
      {
        id: setId,
        name: "Paths",
        type: "edge",
        size: 2,
        colors: ["Stone"],
        variants: [{ tile: cells[0], wang: [0, 0, 1, 0, 0, 0, 0, 0] }],
      },
    ],
  };
  data.project.artworkImports = [pack];
  const { project: decoded, terrainSets } = decode(data);
  assert.deepEqual(terrainSets, [
    { id: setId, name: "Paths", packName: "Test tiles", size: 2, colors: ["Stone"] },
  ]);
  const doc = new SceneDocument(decoded.scenes[0]);
  doc.placePattern("door", tiledStampPattern(stamp), { x: 1, y: 1 }, true);
  const [layer] = decode({
    ...data,
    project: { ...decoded, scenes: [doc.scene] },
  }).project.scenes[0].tileLayers.filter(({ id }) => id === "door");
  assert.deepEqual(layer.terrainPlacements, [{ x: 1, y: 1, cells }]);
  doc.paintTiles("door", "wall", new Set([7]));
  assert.equal(doc.scene.tileLayers[1].terrainPlacements, undefined);
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.tileLayers[1].terrainPlacements, layer.terrainPlacements);

  const badPlacement = { ...layer, terrainPlacements: [{ x: 2, y: 1, cells }] };
  const badScene = { ...doc.scene, tileLayers: [badPlacement] };
  assert.throws(
    () => decode({ ...data, project: { ...decoded, scenes: [badScene] } }),
    /must match the painted tiles/,
  );
  pack.terrainSets[0].colorProbabilities = [0.5];
  assert.deepEqual(decode(data).terrainSets[0].colorProbabilities, [0.5]);
  pack.terrainSets[0].colorProbabilities = [null];
  assert.deepEqual(decode(data).terrainSets[0].colorProbabilities, [null]);
  for (const probabilities of [[-1], [Infinity], ["0.5"], [1, 2], "1"]) {
    pack.terrainSets[0].colorProbabilities = probabilities;
    assert.throws(() => decode(data), /Invalid Tiled terrain probabilities/);
  }
  delete pack.terrainSets[0].colorProbabilities;
  stamp.probability = -1;
  assert.throws(() => decode(data), /Invalid Tiled tile probability/);
  delete stamp.probability;
  pack.terrainSets[0].variants[0].wang[1] = 1;
  assert.throws(() => decode(data), /Invalid Tiled terrain slot/);
});
