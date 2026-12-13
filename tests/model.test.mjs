import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  decode,
  decodeBlockoutComparison,
  SceneDocument,
  Workspace,
} from "../.local/test-js/model.js";
import { decodeArtworkImports } from "../.local/test-js/artwork-model.js";
import { spritePositionRange, offsetSprites } from "../.local/test-js/sprite-editing.js";
import { sceneMetrics } from "../.local/test-js/scene-metrics.js";
import { createTerrainPreview, decodeTerrainPreview } from "../.local/test-js/terrain-brush.js";
import { moveTileRegions } from "../.local/test-js/tile-move.js";

const temp = mkdtempSync(join(tmpdir(), "cartquilt-contract-"));
let response;
let worldResponse;
let terrainResponse;
let blockoutResponse;
try {
  const output = join(temp, "response.json");
  const worldOutput = join(temp, "world.json");
  const blockoutOutput = join(temp, "resolution.json");
  const terrainOutput = join(temp, "terrain.json");
  execFileSync(
    "go",
    [
      "test",
      "-count=1",
      "-run",
      "^Test(WorldPosition|TerrainPreview|BlockoutComparison)?SnapshotResponse$",
      "./internal/editor",
    ],
    {
      env: {
        ...process.env,
        CARTQUILT_CONTRACT_OUTPUT: output,
        CARTQUILT_WORLD_CONTRACT_OUTPUT: worldOutput,
        CARTQUILT_TERRAIN_CONTRACT_OUTPUT: terrainOutput,
        CARTQUILT_BLOCKOUT_CONTRACT_OUTPUT: blockoutOutput,
      },
    },
  );
  response = JSON.parse(readFileSync(output, "utf8"));
  worldResponse = JSON.parse(readFileSync(worldOutput, "utf8"));
  blockoutResponse = JSON.parse(readFileSync(blockoutOutput, "utf8"));
  terrainResponse = JSON.parse(readFileSync(terrainOutput, "utf8"));
} finally {
  rmSync(temp, { recursive: true, force: true });
}

test("checks the HTTP comparison against the reviewed scene and revision", () => {
  const scene = { ...decode(response).project.scenes[0], id: "bank" };
  const read = (data) => decodeBlockoutComparison(data, blockoutResponse.revision, scene);
  const report = read(blockoutResponse);
  assert.equal(report.savedOnly, 1);
  assert.deepEqual(
    report.conflicts,
    [4, 5, 6, 7].map((x) => ({ x, y: 1, baseline: undefined, saved: "water", draft: "blocked" })),
  );
  const [first] = blockoutResponse.conflicts;
  for (const change of [
    { revision: "old" },
    { sceneId: "other" },
    { draftOnly: -1 },
    { identical: 280 },
    { conflicts: [first, first] },
    { conflicts: [{ ...first, x: 20 }] },
    { conflicts: [{ ...first, draft: first.saved }] },
    { conflicts: [{ ...first, baseline: "unknown" }] },
  ]) {
    assert.throws(() => read({ ...blockoutResponse, ...change }), /Invalid/);
  }
});

test("replaces disputed strokes with a single step while preserving Artwork and earlier history", () => {
  const original = {
    ...decode(response).project.scenes[0],
    tileLayers: [{ id: "floor", name: "Floor", hidden: false, tiles: [] }],
  };
  const doc = new SceneDocument(original);
  doc.paintBlockout(new Set([0]), "walkable");
  doc.refreshSceneLayers(doc.scene, "blockout");
  const base = doc.baseline;
  doc.paintBlockout(new Set([1, 2]), "blocked");
  doc.paintTiles("floor", "rug", new Set([6]));
  doc.paintBlockout(new Set([3, 4]), "blocked");
  const working = doc.scene.tileLayers;
  const saved = new SceneDocument(base);
  saved.paintBlockout(new Set([1, 2, 3, 4, 5]), "water");
  const merged = new SceneDocument(saved.scene);
  merged.paintBlockout(new Set([1, 3]), "blocked");
  doc.acceptBlockoutResolution(saved.scene, merged.scene);
  doc.refreshSceneLayers(merged.scene, "blockout");
  assert.deepEqual(doc.draftTargets, ["tileLayers"]);
  assert.deepEqual(doc.scene.tileLayers, working);
  assert.equal(doc.describeHistory("undo"), "resolve cells · Blockout");
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.blockout, saved.scene.blockout);
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.tileLayers, original.tileLayers);
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.blockout.terrain, [
    { kind: "water", x: 1, y: 0, width: 5, height: 1 },
  ]);
  assert.equal(doc.canUndo, false);
  for (let i = 0; i < 3; i++) doc.restoreDraft("redo");
  assert.deepEqual(doc.scene.blockout, merged.scene.blockout);
  assert.deepEqual(doc.scene.tileLayers, working);
});

test("decodes compact Terrain preview responses from the HTTP handler", () => {
  const [scene] = decode(terrainResponse.snapshot).project.scenes;
  const [layer] = scene.tileLayers;
  for (const { name, response, expected } of terrainResponse.cases) {
    const next = decodeTerrainPreview(response, scene, layer);
    assert.deepEqual(next, expected && { hidden: false, ...expected }, name);
    if (next) {
      const untouched = layer.tiles.find(({ x, y }) => x === 8 && y === 0);
      assert.ok(next.tiles.includes(untouched), "reuse objects outside the patch");
    }
  }
  for (const malformed of [
    { changed: false, patch: {} },
    { changed: true },
    {
      changed: true,
      patch: {
        tiles: [
          { at: 0, delete: 2 },
          { at: 1, delete: 1 },
        ],
      },
    },
    { changed: true, patch: { tiles: [{ at: layer.tiles.length + 1, delete: 1 }] } },
    { changed: true, patch: { tiles: [{ at: 0, delete: 1, insert: [{ tile: "wall" }] }] } },
  ]) {
    assert.throws(() => decodeTerrainPreview(malformed, scene, layer), /Invalid/);
  }
});

test("encodes only the unsaved layer edits in a Terrain preview request", async (t) => {
  const [scene] = decode(terrainResponse.snapshot).project.scenes;
  const [layer] = scene.tileLayers;
  const [{ setId }] = layer.terrainPlacements;
  const { revision } = terrainResponse.snapshot;
  const wall = { tile: "wall", x: 6, y: 0, width: 1, height: 1 };
  const working = {
    ...structuredClone(layer),
    tiles: [...layer.tiles.slice(4), wall, ...layer.tiles.slice(0, 4)],
    terrainPlacements: layer.terrainPlacements.slice(1),
  };
  const requests = [];
  const originalLocation = globalThis.location;
  globalThis.location = new URL("http://localhost/projects/fixture/");
  t.after(() => {
    globalThis.location = originalLocation;
  });
  t.mock.method(globalThis, "fetch", async (_path, init) => {
    requests.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ changed: false }) };
  });
  const request = (layer, saved, target = [4], brushSize = 1) =>
    createTerrainPreview(scene, revision, layer, saved, setId, 1, 2, brushSize).request(
      target,
      new AbortController().signal,
    );
  await request(structuredClone(layer), layer);
  await request(working, layer);
  await request({ id: "draft", name: "Draft", tiles: [] });
  const area = { x: 3, y: 1, width: 2, height: 1 };
  await request(layer, layer, { area });
  const fill = { seed: { x: 4, y: 0 }, bounds: area };
  await request(layer, layer, { fill });
  await request(layer, layer, { selection: area });
  await request(layer, layer, [4], 5);
  await request(layer, layer, { area }, 5);
  const clean = {
    baseRevision: revision,
    layerId: layer.id,
    stroke: { setId, color: 1, cells: [{ x: 4, y: 0 }] },
  };
  assert.deepEqual(requests, [
    clean,
    {
      ...clean,
      draft: {
        name: layer.name,
        hidden: false,
        tiles: [
          { at: 0, delete: 4, insert: [] },
          { at: layer.tiles.length, delete: 0, insert: [wall, ...layer.tiles.slice(0, 4)] },
        ],
        placements: [{ at: 0, delete: 1, insert: [] }],
      },
    },
    { ...clean, layerId: "draft", draft: { name: "Draft" } },
    { ...clean, stroke: { setId, color: 1, area } },
    { ...clean, stroke: { setId, color: 1, fill } },
    { ...clean, stroke: { setId, color: 1, selection: area } },
    { ...clean, stroke: { ...clean.stroke, brushSize: 5 } },
    { ...clean, stroke: { setId, color: 1, area } },
  ]);
});

test("moving part of a tile region retains every cell outside the selection", () => {
  const tile = (x, y, width, height) => ({ tile: "wall", x, y, width, height });
  const tiles = [tile(1, 1, 4, 4)];
  const scene = { width: 10, height: 8 };
  const selection = { x: 2, y: 2, width: 2, height: 2 };
  assert.equal(moveTileRegions(tiles, scene, selection, selection), tiles);
  assert.deepEqual(moveTileRegions(tiles, scene, selection, { x: 7, y: 2 }), [
    tile(1, 1, 4, 1),
    tile(1, 4, 4, 1),
    tile(1, 2, 1, 2),
    tile(4, 2, 1, 2),
    tile(7, 2, 2, 2),
  ]);
});

test("queued artwork edits retain their submission order and failures leave history intact", () => {
  const doc = new SceneDocument(decode(response).project.scenes[0]);
  const first = doc.beginArtworkEdit();
  const second = doc.beginArtworkEdit();
  const failed = doc.beginArtworkEdit();
  const move = { op: "move-actor", actorId: "courier", position: { x: 73, y: 66 } };
  const paint = { op: "restore-layers", layers: [] };
  first(move);
  second(paint);
  failed();
  assert.deepEqual(doc.artworkHistory("undo"), paint);
  doc.acceptArtworkHistory("undo", paint);
  assert.deepEqual(doc.artworkHistory("undo"), move);
  assert.deepEqual(doc.artworkHistory("redo"), paint);
});

test("service snapshot decodes with stable scene and actor IDs", () => {
  const snapshot = decode(response);
  assert.deepEqual(
    snapshot.project.scenes.map((s) => s.id),
    ["willow-bank", "loom-yard"],
  );
  assert.equal(snapshot.project.scenes[0].actors[0].id, "courier");
});
test("Live actor handoffs bind the saved scene, selection generation and exact candidate", () => {
  const open = () => {
    const snapshot = decode(response);
    const scene = snapshot.project.scenes[0];
    const w = new Workspace(snapshot);
    w.openScene(scene.id);
    w.sceneModes.set(scene.id, "sprites");
    w.selectActors(scene.id, ["courier"]);
    w.actorHandoff.share(w);
    return w;
  };
  const workspace = open();
  const handoff = workspace.actorHandoff;
  const { sceneId, generation, revision: baseRevision } = handoff.current(workspace);
  const preview = { sceneId, generation, baseRevision, action: "preview", offset: { x: 1, y: 0 } };
  const doc = workspace.documentFor(sceneId);
  const camera = { ...workspace.viewportCamera };
  const before = doc.scene;
  assert.throws(
    () => handoff.run(workspace, { ...preview, offset: { x: 999, y: 0 } }),
    /full selection/,
  );
  assert.throws(
    () => handoff.run(workspace, { ...preview, offset: { x: 1.5, y: 0 } }),
    /whole-pixel/,
  );
  handoff.run(workspace, preview);
  const stage = { sceneId, generation, baseRevision, action: "stage", reviewId: handoff.review.id };
  assert.throws(
    () => handoff.run(workspace, { ...stage, reviewId: "different" }),
    /actor move changed/,
  );
  assert.throws(
    () => handoff.run(workspace, { ...stage, baseRevision: "old" }),
    /selection changed/,
  );
  const twin = open();
  assert.throws(() => twin.actorHandoff.run(twin, preview), /selection changed/);
  workspace.selectActors(sceneId, []);
  workspace.selectActors(sceneId, ["courier"]);
  handoff.share(workspace);
  assert.throws(() => handoff.run(workspace, stage), /selection changed/);
  const next = { ...preview, generation: handoff.current(workspace).generation };
  handoff.run(workspace, next);
  const pending = { ...stage, generation: next.generation, reviewId: handoff.review.id };
  assert.deepEqual(workspace.viewportCamera, camera);
  const resized = structuredClone(workspace.snapshot);
  resized.revision = "new";
  resized.project.scenes[0].width++;
  workspace.refreshSceneSnapshot(resized);
  assert.equal(handoff.current(workspace), undefined);
  assert.throws(() => handoff.run(workspace, pending), /selection changed/);
  assert.equal(doc.scene, before);
  assert.equal(doc.hasActorChanges, false);
});

test("the browser reads saved World positions at both limits after alternate-side placement", () => {
  const scenes = decode(worldResponse).project.scenes;
  const high = scenes[1].world.x;
  assert.ok(high === Number.MAX_SAFE_INTEGER || high === 2 ** 31 - 1);
  const low = high === Number.MAX_SAFE_INTEGER ? Number.MIN_SAFE_INTEGER : -(2 ** 31);
  assert.deepEqual(
    [scenes[0], scenes[1], scenes.at(-1)].map((scene) => scene.world),
    [
      { x: high - 232, y: low },
      { x: high, y: low },
      { x: low, y: high },
    ],
  );
  assert.equal(scenes.length, 4);
  assert.notDeepEqual(scenes[2].world, scenes[1].world);
  for (const axis of ["x", "y"]) {
    for (const value of [Number.MIN_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER + 1]) {
      const bad = structuredClone(worldResponse);
      bad.project.scenes[1].world[axis] = value;
      assert.throws(() => decode(bad), {
        message: `Invalid World position for scene "${scenes[1].id}"`,
      });
    }
  }
});
test("decodes optional actor footprints with signed pixel offsets and positive sizes", () => {
  const fixture = structuredClone(response);
  const actor = fixture.project.scenes[0].actors[0];
  assert.equal(decode(fixture).project.scenes[0].actors[0].footprint, undefined);
  actor.footprint = { x: -2, y: 13, width: 3, height: 6 };
  assert.deepEqual(decode(fixture).project.scenes[0].actors[0].footprint, actor.footprint);
  for (const invalid of [{ width: 0 }, { x: 0.5 }, { height: 8193 }]) {
    const copy = structuredClone(fixture);
    Object.assign(copy.project.scenes[0].actors[0].footprint, invalid);
    assert.throws(() => decode(copy), /Invalid coordinate or dimension/);
  }
});
test("decodes collision overrides independently from terrain", () => {
  const fixture = structuredClone(response);
  const area = { x: 1, y: 1, width: 2, height: 1 };
  const blockout = { profile: "top-down", terrain: [{ kind: "blocked", ...area }] };
  fixture.project.scenes[0].blockout = blockout;
  assert.equal(decode(fixture).project.scenes[0].blockout.collisionOverrides, undefined);
  blockout.collisionOverrides = [{ kind: "open", ...area }];
  assert.deepEqual(
    decode(fixture).project.scenes[0].blockout.collisionOverrides,
    blockout.collisionOverrides,
  );
  blockout.collisionOverrides.push({ kind: "blocked", ...area });
  assert.throws(() => decode(fixture), /Overlapping blockout collision override/);
  blockout.collisionOverrides = [{ kind: "walkable", ...area }];
  assert.throws(() => decode(fixture), /Invalid blockout collision override kind/);
});
test("reject malformed and ambiguous responses before attaching views", () => {
  for (const mutate of [
    (v) => v.project.scenes.push(v.project.scenes[0]),
    (v) => (v.project.scenes[0].actors[0].x = 149),
    (v) => (v.project.scenes[0].world = null),
    (v) => (v.project.scenes[0].art = "../other.png"),
    (v) => (v.project.version = 2),
    (v) => delete v.revision,
  ]) {
    const bad = structuredClone(response);
    mutate(bad);
    assert.throws(() => decode(bad));
  }
});
test("coordinate edits group during typing, undo to baseline and branch after redo", () => {
  const scene = decode(response).project.scenes[0],
    doc = new SceneDocument(scene);
  const move = (value, group) =>
    doc.apply({ type: "moveActor", actor: "courier", axis: "x", value }, group);
  const group = Symbol(),
    initial = scene.actors[0].x;
  move(8, group);
  move(initial + 8, group);
  assert.equal(doc.dirty, true);
  assert.equal(scene.actors[0].x, initial);
  assert.throws(() => move(999));
  assert.equal(doc.scene.actors[0].x, initial + 8);
  doc.undo();
  assert.equal(doc.dirty, false);
  assert.equal(doc.canUndo, false);
  doc.redo();
  assert.equal(doc.scene.actors[0].x, initial + 8);
  doc.undo();
  move(initial + 1);
  assert.equal(doc.canRedo, false);
  move(initial);
  assert.equal(doc.dirty, false);
});
test("changing desk and scene preserves selection, placement, camera and history", () => {
  const w = new Workspace(decode(response));
  w.camera.x += 23;
  assert.equal(w.layoutDirty, false);
  const initialX = w.positions.get("willow-bank").x;
  w.positions.get("willow-bank").x += 8;
  assert.equal(w.layoutDirty, true);
  const willow = w.active;
  w.openScene("willow-bank");
  Object.assign(w.viewportCamera, { x: 31, y: -20, zoom: 2 });
  w.objects.set(w.selected, "courier");
  willow.apply({ type: "moveActor", actor: "courier", axis: "x", value: 81 });
  w.desk = "world";
  w.selected = "loom-yard";
  assert.equal(w.active.dirty, false);
  w.openScene("willow-bank");
  assert.deepEqual(w.viewportCamera, { x: 0, y: 0, zoom: 1 });
  assert.equal(w.objects.get(w.selected), "courier");
  assert.equal(w.active.scene.actors[0].x, 81);
  w.active.undo();
  assert.equal(w.active.dirty, false);
  assert.equal(w.camera.x, 23);
  assert.equal(w.positions.get(w.selected).x, initialX + 8);
});
test("an empty saved project opens on the world desk", () => {
  const empty = structuredClone(response);
  empty.project.scenes = [];
  const workspace = new Workspace(decode(empty));
  assert.equal(workspace.desk, "world");
  assert.equal(workspace.selected, undefined);
  assert.equal(workspace.documents.size, 0);
  assert.equal(workspace.layoutDirty, false);
});

test("new blank scenes advance the saved revision and preserve the existing draft", () => {
  const snapshot = decode(response);
  const workspace = new Workspace(snapshot);
  const willow = workspace.active;
  willow.apply({ type: "moveActor", actor: "courier", axis: "x", value: 81 });
  workspace.positionFor("willow-bank").x += 8;
  const added = structuredClone(response);
  added.revision = "1".repeat(64);
  added.project.scenes.push({
    id: "dye-garden",
    name: "Dye Garden",
    art: "",
    width: 20,
    height: 18,
    world: { x: 640, y: 0 },
    actors: [],
  });
  workspace.acceptSceneAdditions(decode(added));
  assert.equal(workspace.snapshot.revision, added.revision);
  assert.equal(workspace.active, willow);
  assert.equal(willow.dirty, true);
  assert.equal(workspace.layoutDirty, true);
  assert.equal(workspace.documentFor("dye-garden").scene.art, "");
  added.project.scenes[0].name = "Changed on disk";
  assert.throws(
    () => workspace.acceptSceneAdditions(decode(added)),
    /Existing project data changed/,
  );
  assert.equal(workspace.active, willow);
});

test("sprite tile estimates count shared assets once and hardware sprites per placement", () => {
  const scene = decode(response).project.scenes[0];
  const courier = scene.actors[0];
  scene.actors = Array.from({ length: 6 }, (_, index) => ({
    ...courier,
    id: `actor-${index}`,
  }));
  const metrics = sceneMetrics(scene);
  assert.equal(metrics.actors, 6);
  assert.equal(metrics.spriteTiles, 4);
  assert.deepEqual(metrics.gbc, { hardwareSprites: 24, peakScanline: 12, overBudget: true });
  assert.equal(sceneMetrics({ ...scene, width: 21 }).gbc, undefined);
});

test("scene metadata updates preserve actor undo and redo history", () => {
  const workspace = new Workspace(decode(response));
  const willow = workspace.active;
  willow.apply({ type: "moveActor", actor: "courier", axis: "x", value: 81 });
  const renamed = structuredClone(response);
  renamed.revision = "a".repeat(64);
  renamed.project.scenes[0].name = "Reed Bank";
  workspace.acceptSceneAction(decode(renamed), "willow-bank", "rename");
  assert.equal(workspace.active, willow);
  assert.equal(willow.scene.actors[0].x, 81);
  willow.undo();
  assert.equal(willow.scene.name, "Reed Bank");
  assert.equal(willow.dirty, false);

  renamed.project.scenes[0].color = "#a1b2c3";
  workspace.acceptSceneAction(decode(renamed), "willow-bank", "color");
  willow.redo();
  assert.equal(willow.scene.color, "#a1b2c3");
  assert.equal(willow.scene.actors[0].x, 81);

  workspace.desk = "scene";
  renamed.project.scenes.shift();
  workspace.acceptSceneAction(decode(renamed), "willow-bank", "delete");
  assert.equal(workspace.desk, "world");
  assert.equal(workspace.selected, "loom-yard");
  assert.equal(workspace.documents.has("willow-bank"), false);
});

test("accepting a position save keeps any newer drag and the actor draft", () => {
  const workspace = new Workspace(decode(response));
  workspace.active.apply({ type: "moveActor", actor: "courier", axis: "x", value: 81 });
  const next = structuredClone(response);
  next.revision = "b".repeat(64);
  next.project.scenes[0].world = { x: 16, y: -8 };
  workspace.positions.set("willow-bank", { x: 24, y: -8 });
  workspace.acceptSceneAction(decode(next), "willow-bank", "position");
  assert.equal(workspace.layoutDirty, true);
  assert.equal(workspace.positionFor("willow-bank").x, 24);
  assert.equal(workspace.active.scene.actors[0].x, 81);
  next.project.scenes[0].world.x = 24;
  workspace.acceptSceneAction(decode(next), "willow-bank", "position");
  assert.equal(workspace.layoutDirty, false);
  workspace.active.undo();
  assert.equal(workspace.active.dirty, false);
  assert.deepEqual(workspace.active.scene.world, { x: 24, y: -8 });
});

test("legacy scenes decode with empty connections and linked exits resolve by stable IDs", () => {
  const old = decode(response);
  assert.deepEqual(old.project.scenes[0].entrances, []);
  assert.deepEqual(old.project.scenes[0].exits, []);
  const linked = structuredClone(response);
  linked.project.scenes[1].entrances = [{ id: "west-gate", name: "West gate", x: 0, y: 2 }];
  linked.project.scenes[0].exits = [
    {
      id: "east-gate",
      name: "East gate",
      x: 19,
      y: 2,
      width: 1,
      height: 2,
      destination: { sceneId: "loom-yard", entranceId: "west-gate" },
    },
  ];
  const snapshot = decode(linked);
  assert.equal(sceneMetrics(snapshot.project.scenes[0]).triggers, 1);
  linked.project.scenes[1].entrances = [];
  assert.throws(() => decode(linked), /Invalid destination/);
});

test("scene and actor bounds match the saved project contract", () => {
  const fixture = structuredClone(response);
  const scene = fixture.project.scenes[0];
  scene.width = 1024;
  const actor = scene.actors[0];
  actor.x = 1024 * 8 - actor.width;
  const decoded = decode(fixture);
  assert.equal(decoded.project.scenes[0].actors[0].x, actor.x);
  actor.x++;
  assert.throws(() => decode(fixture), /Invalid coordinate or dimension/);
  actor.x--;
  scene.width++;
  assert.throws(() => decode(fixture), /Invalid coordinate or dimension/);
});

test("pixel edits bound every image and leave history intact after rejection", () => {
  const fixture = structuredClone(response);
  const scene = fixture.project.scenes[0];
  const actor = scene.actors[0];
  actor.x = 1;
  scene.actors.push({ ...actor, id: "second", width: 24, x: scene.width * 8 - 25 });
  const doc = new Workspace(decode(fixture)).active;
  const before = doc.scene.actors;
  assert.deepEqual(spritePositionRange(before, doc.scene, "x"), { value: 0, min: -1, max: 1 });
  assert.deepEqual(spritePositionRange([before[1]], doc.scene, "x"), {
    value: scene.width * 8 - 25,
    min: 0,
    max: scene.width * 8 - 24,
  });
  doc.changeActorCanvas(offsetSprites(before, { x: 1, y: 0 }));
  doc.restoreDraft("undo");
  for (const x of [-2, 2, 0.5, Number.NaN]) {
    assert.throws(
      () => doc.changeActorCanvas(offsetSprites(before, { x, y: 0 })),
      /full selection/,
    );
    assert.deepEqual(doc.actorCanvasChanges(), []);
    assert.equal(doc.describeHistory("redo"), "move · Sprites");
  }
});

test("a saved entrance survives undo and redo of an actor draft", () => {
  const workspace = new Workspace(decode(response));
  const doc = workspace.active;
  const originalX = doc.scene.actors[0].x;
  doc.apply({ type: "moveActor", actor: "courier", axis: "x", value: originalX + 1 });

  const updated = structuredClone(response);
  const entrance = { id: "west-gate", name: "West gate", x: 2, y: 3 };
  updated.project.scenes[0].entrances = [entrance];
  workspace.acceptSceneAction(decode(updated), doc.scene.id, "connection");
  assert.equal(doc.dirty, true);
  doc.undo();
  assert.equal(doc.dirty, false);
  assert.deepEqual(doc.scene.entrances, [entrance]);
  doc.redo();
  assert.equal(doc.scene.actors[0].x, originalX + 1);
  assert.deepEqual(doc.scene.entrances, [entrance]);
});

test("blockout rejects invalid terrain and preserves independent actor history", () => {
  const workspace = new Workspace(decode(response));
  const document = workspace.active;
  assert.deepEqual(document.scene.blockout, { profile: "top-down", terrain: [], elements: [] });
  const originalX = document.scene.actors[0].x;
  document.apply({ type: "moveActor", actor: "courier", axis: "x", value: originalX + 1 });

  const fixture = structuredClone(response);
  const terrain = { kind: "blocked", x: 2, y: 2, width: 3, height: 2 };
  const blockout = { profile: "platformer", terrain: [terrain] };
  fixture.project.scenes[0].blockout = blockout;
  workspace.acceptSceneAction(decode(fixture), document.scene.id, "blockout");
  document.undo();
  assert.deepEqual(document.scene.blockout.terrain, [terrain]);
  assert.equal(document.scene.actors[0].x, originalX);

  blockout.terrain.push({ ...terrain, kind: "water" });
  assert.throws(() => decode(fixture), /Overlapping blockout terrain/);
});

test("actor drafts and saved blockout edits use the same scene history", async () => {
  const doc = new SceneDocument(decode(response).project.scenes[0]);
  const actorX = doc.scene.actors[0].x;
  const original = doc.baseline.blockout;
  const marked = { ...original, profile: "platformer" };
  const save = async (blockout) => {
    doc.acceptSceneMetadata({ ...doc.baseline, blockout });
  };

  doc.apply({ type: "moveActor", actor: "courier", axis: "x", value: actorX + 1 });
  const finish = doc.beginBlockoutEdit();
  await save(marked);
  finish(original);
  assert.equal(doc.hasBlockoutHistory("undo"), true);
  await assert.rejects(
    doc.restoreBlockoutHistory("undo", async () => {
      throw Error("stale revision");
    }),
    /stale revision/,
  );
  assert.equal(doc.hasBlockoutHistory("undo"), true);
  assert.equal(doc.canRedo, false);

  await doc.restoreBlockoutHistory("undo", save);
  assert.equal(doc.scene.blockout.profile, "top-down");
  assert.equal(doc.scene.actors[0].x, actorX + 1);
  doc.undo();
  assert.equal(doc.scene.actors[0].x, actorX);
  doc.redo();
  await doc.restoreBlockoutHistory("redo", save);
  assert.equal(doc.scene.blockout.profile, "platformer");
  assert.equal(doc.scene.actors[0].x, actorX + 1);

  await doc.restoreBlockoutHistory("undo", save);
  doc.apply({ type: "moveActor", actor: "courier", axis: "x", value: actorX + 2 });
  assert.equal(doc.canRedo, false);
});

test("a later actor edit stays ahead of a pending blockout save in undo history", async () => {
  const doc = new SceneDocument(decode(response).project.scenes[0]);
  const actorX = doc.scene.actors[0].x;
  const original = doc.baseline.blockout;
  const finish = doc.beginBlockoutEdit();
  doc.apply({ type: "moveActor", actor: "courier", axis: "x", value: actorX + 1 });
  const save = async (blockout) => doc.acceptSceneMetadata({ ...doc.baseline, blockout });
  await save({ ...original, profile: "platformer" });
  finish(original);

  doc.undo();
  assert.equal(doc.scene.actors[0].x, actorX);
  assert.equal(doc.scene.blockout.profile, "platformer");
  await doc.restoreBlockoutHistory("undo", save);
  assert.equal(doc.scene.blockout.profile, "top-down");

  doc.beginBlockoutEdit()(original);
  doc.beginBlockoutEdit()();
  assert.equal(doc.canUndo, false);
  assert.equal(doc.canRedo, true);
});

test("the 51st blockout edit trims the oldest blockout step and preserves actor undo", async () => {
  const doc = new SceneDocument(decode(response).project.scenes[0]);
  const save = async (blockout) => doc.acceptSceneMetadata({ ...doc.baseline, blockout });
  const actorX = doc.scene.actors[0].x;
  doc.apply({ type: "moveActor", actor: "courier", axis: "x", value: actorX + 1 });

  const committedEdits = 51;
  for (let x = 0; x < committedEdits; x++) {
    const finish = doc.beginBlockoutEdit();
    const previous = doc.baseline.blockout;
    const marker = {
      kind: "player-spawn",
      id: "spawn",
      x: x % doc.scene.width,
      y: 0,
      width: 1,
      height: 1,
    };
    await save({ ...previous, elements: [marker] });
    finish(previous);
  }

  let undone = 0;
  while (doc.hasBlockoutHistory("undo")) {
    await doc.restoreBlockoutHistory("undo", save);
    undone++;
  }
  assert.equal(undone, 50);
  assert.equal(doc.scene.blockout.elements[0].x, 0);
  assert.equal(doc.scene.actors[0].x, actorX + 1);
  assert.equal(doc.canUndo, true);
  doc.undo();
  assert.equal(doc.scene.actors[0].x, actorX);
  assert.equal(doc.dirty, false);
  assert.equal(doc.canUndo, false);

  doc.redo();
  assert.equal(doc.scene.actors[0].x, actorX + 1);
  while (doc.hasBlockoutHistory("redo")) {
    await doc.restoreBlockoutHistory("redo", save);
  }
  assert.equal(doc.scene.blockout.elements[0].x, (committedEdits - 1) % doc.scene.width);
  assert.equal(doc.canRedo, false);
});

test("accepting a saved Courier placement keeps an existing actor draft and history", () => {
  const w = new Workspace(decode(response));
  const doc = w.active;
  const original = doc.scene.actors[0];
  doc.apply({ type: "moveActor", actor: original.id, axis: "x", value: original.x + 1 });

  const updated = structuredClone(response);
  const placed = {
    id: "actor-placed",
    name: "Courier",
    sprite: "starter:courier",
    x: 16,
    y: 16,
    width: 12,
    height: 16,
  };
  updated.project.scenes[0].actors.push(placed);
  w.acceptSceneAction(decode(updated), doc.scene.id, "artwork", {
    op: "place-sprite",
    sprite: placed.sprite,
  });
  assert.equal(doc.dirty, true);
  assert.equal(doc.scene.actors[0].x, original.x + 1);
  doc.undo();
  assert.deepEqual(doc.scene.actors, [original, placed]);
  assert.equal(doc.dirty, false);
  doc.redo();
  assert.deepEqual(doc.scene.actors, [{ ...original, x: original.x + 1 }, placed]);

  doc.apply({ type: "moveActor", actor: placed.id, axis: "x", value: 24 });
  const remove = { op: "remove-actor", actorId: placed.id };
  const finish = doc.beginArtworkEdit();
  const inverse = doc.captureArtworkInverse(remove);
  updated.project.scenes[0].actors.pop();
  w.acceptSceneAction(decode(updated), doc.scene.id, "artwork", remove);
  finish(inverse(JSON.stringify(placed)));
  assert.deepEqual(doc.scene.actors, [{ ...original, x: original.x + 1 }]);
  const restore = doc.artworkHistory("undo");
  updated.project.scenes[0].actors.push(placed);
  w.acceptSceneAction(decode(updated), doc.scene.id, "artwork", restore);
  doc.acceptArtworkHistory("undo", remove);
  assert.equal(doc.scene.actors[1].x, 24);
  doc.undo();
  assert.deepEqual(doc.scene.actors, [{ ...original, x: original.x + 1 }, placed]);
  doc.undo();
  assert.deepEqual(doc.scene.actors, [original, placed]);
  assert.equal(doc.dirty, false);
});

test("scene replacement isolates pending actor writes and skips confirmed edits", () => {
  for (const change of ["resize", "delete"]) {
    for (const confirmed of [false, true]) {
      const original = decode(response);
      const workspace = new Workspace(original);
      const scene = original.project.scenes[0];
      const doc = workspace.documentFor(scene.id);
      const edit = {
        op: "remove-actor",
        actorId: scene.actors[0].id,
        expectedActor: scene.actors[0],
      };
      doc.beginActorHistoryWrite(
        edit,
        { id: "receipt-a", baseRevision: original.revision, captureInverse: () => undefined },
        true,
      );
      if (confirmed) doc.finishPendingActorEdit(edit);
      const next = structuredClone(original);
      if (change === "resize") next.project.scenes[0].width++;
      else next.project.scenes.shift();
      workspace.refreshSceneSnapshot(next);
      assert.equal(workspace.detachedBlockouts.size, confirmed ? 0 : 1);
      assert.equal(
        [...workspace.documents.values()].some((d) => d.hasUnresolvedEdits),
        false,
      );
      if (!confirmed) {
        const [detached] = workspace.detachedBlockouts.values();
        assert.equal(detached.scene.id, scene.id);
        assert.deepEqual(detached.unconfirmedActorWrites[0].edit, edit);
        assert.equal(detached.unconfirmedActorWrites[0].historyWriteId, "receipt-a");
      }
    }
  }
});

test("a deleted scene's recovery draft stays separate when a new scene reuses its ID", () => {
  for (const resizeFirst of [false, true]) {
    const snapshot = decode(response);
    const workspace = new Workspace(snapshot);
    const scene = snapshot.project.scenes[0];
    const draft = workspace.documentFor(scene.id);
    draft.stagedSprite = {
      spriteId: "starter:courier",
      point: { x: 1, y: 1 },
      actorId: "courier-draft",
    };
    assert.deepEqual([...workspace.dirtySceneIds], [scene.id]);
    if (resizeFirst) {
      const resized = structuredClone(snapshot);
      resized.project.scenes[0].width++;
      workspace.refreshSceneSnapshot(resized);
      assert.deepEqual([...workspace.dirtySceneIds], [scene.id]);
    }
    const deleted = structuredClone(workspace.snapshot);
    deleted.project.scenes.shift();
    if (resizeFirst) workspace.acceptSceneAction(deleted, scene.id, "delete");
    else workspace.refreshSceneSnapshot(deleted);

    const recreated = structuredClone(deleted);
    recreated.project.scenes.push({ ...scene, name: "Replacement room" });
    workspace.acceptSceneAdditions(recreated);

    assert.deepEqual([...workspace.detachedBlockouts.values()], [draft]);
    assert.deepEqual([...workspace.dirtySceneIds], []);
  }
});

test("per-scene status reuses unchanged layer comparisons and reflects layer edits", (t) => {
  const workspace = new Workspace(decode(response));
  assert.deepEqual([...workspace.dirtySceneIds], []);

  const stringify = t.mock.method(JSON, "stringify");
  const unchanged = [...workspace.dirtySceneIds];
  stringify.mock.restore();
  assert.equal(stringify.mock.callCount(), 0);
  assert.deepEqual(unchanged, []);

  const doc = workspace.active;
  doc.addTileLayer("new-layer", "New layer");
  assert.deepEqual([...workspace.dirtySceneIds], [doc.scene.id]);
  doc.restoreDraft("undo");
  assert.deepEqual([...workspace.dirtySceneIds], []);
});

test("undo and redo saved paint after live terrain and artwork edits preserve remote cells", () => {
  const scene = decode(response).project.scenes[0];
  const doc = new SceneDocument({
    ...scene,
    tileLayers: [{ id: "floor", name: "Floor", hidden: false, tiles: [] }],
  });
  doc.paintBlockout(new Set([0, 1]), "blocked");
  doc.paintTiles("floor", "wall", new Set([0, 1]));
  doc.acceptSceneMetadata(doc.scene);
  const region = { x: 1, y: 0, width: 2, height: 1 };
  const local = { ...region, x: 0, width: 1 };
  doc.refreshSceneLayers({
    ...doc.scene,
    blockout: {
      ...doc.scene.blockout,
      terrain: [
        { ...local, kind: "blocked" },
        { ...region, kind: "water" },
      ],
    },
    tileLayers: [
      {
        ...doc.scene.tileLayers[0],
        tiles: [
          { ...local, tile: "wall" },
          { ...region, tile: "rug" },
        ],
      },
    ],
  });
  assert.equal(doc.describeHistory("undo"), "paint · Artwork · Floor");
  doc.restoreDraft("undo");
  assert.equal(doc.describeHistory("undo"), "paint terrain · Blockout");
  assert.equal(doc.describeHistory("redo"), "paint · Artwork · Floor");
  assert.deepEqual(doc.scene.tileLayers[0].tiles, [{ ...region, tile: "rug" }]);
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.blockout.terrain, [{ ...region, kind: "water" }]);
  doc.restoreDraft("redo");
  doc.restoreDraft("redo");
  assert.deepEqual(doc.scene.blockout.terrain, [
    { ...local, kind: "blocked" },
    { ...region, kind: "water" },
  ]);
  assert.deepEqual(doc.scene.tileLayers[0].tiles, [
    { ...local, tile: "wall" },
    { ...region, tile: "rug" },
  ]);
});

test("marker undo and redo retain an independently added live marker", () => {
  const doc = new SceneDocument(decode(response).project.scenes[0]);
  doc.editBlockoutElement({
    op: "place",
    kind: "note",
    label: "Local",
    area: { x: 1, y: 1, width: 1, height: 1 },
  });
  doc.acceptSceneMetadata(doc.scene);
  const local = doc.scene.blockout.elements[0];
  const remote = { ...local, id: "remote-note", label: "Remote", x: 3 };
  doc.refreshSceneLayers({
    ...doc.scene,
    blockout: { ...doc.scene.blockout, elements: [local, remote] },
  });
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.blockout.elements, [remote]);
  doc.restoreDraft("redo");
  assert.deepEqual(doc.scene.blockout.elements, [local, remote]);
});

test("layer undo and redo retain an independently added live layer in stack order", () => {
  const doc = new SceneDocument({ ...decode(response).project.scenes[0], tileLayers: [] });
  doc.addTileLayer("local", "Local");
  doc.acceptSceneMetadata(doc.scene);
  const local = doc.scene.tileLayers[0];
  const remote = { ...local, id: "remote", name: "Remote" };
  doc.refreshSceneLayers({ ...doc.scene, tileLayers: [remote, local] });
  doc.restoreDraft("undo");
  assert.deepEqual(doc.scene.tileLayers, [remote]);
  doc.restoreDraft("redo");
  assert.deepEqual(doc.scene.tileLayers, [remote, local]);
});

test("decodes artwork import usage and rejects invalid scene references and counts", () => {
  const data = {
    revision: "a".repeat(64),
    imports: [
      {
        packId: `import-${"b".repeat(32)}`,
        name: "Forest",
        assetCount: 32,
        tileSheet: { width: 128, height: 16, tileSize: 8, columns: 16, margin: 0, spacing: 0 },
        usedBy: [{ sceneId: "forest-gate", name: "Forest Gate", paintedCells: 6, actors: 0 }],
      },
      { packId: `import-${"c".repeat(32)}`, name: "Courier sprite", assetCount: 1, usedBy: [] },
    ],
  };
  assert.deepEqual(decodeArtworkImports(data), data);
  for (const fields of [{ sceneId: "../invalid" }, { paintedCells: -1 }, { actors: 1.5 }]) {
    const invalid = structuredClone(data);
    Object.assign(invalid.imports[0].usedBy[0], fields);
    assert.throws(() => decodeArtworkImports(invalid), /Invalid artwork import list/);
  }
  for (const fields of [{ columns: 0 }, { spacing: 1 }, { tileSize: 3 }, { margin: -1 }]) {
    const invalid = structuredClone(data);
    Object.assign(invalid.imports[0].tileSheet, fields);
    assert.throws(() => decodeArtworkImports(invalid), /Invalid artwork import list/);
  }
});

test("the next draft operation follows its layer ID through removal, rename and branching", () => {
  const doc = new SceneDocument({ ...decode(response).project.scenes[0], tileLayers: [] });
  doc.addTileLayer("a", "Floor");
  doc.paintTiles("a", "rug", new Set([0]));
  doc.renameTileLayer("a", "Rugs");
  doc.editTileLayer({ op: "remove-layer", layerId: "a" });
  assert.equal(doc.describeHistory("undo"), "remove layer · Artwork · Rugs");
  doc.restoreDraft("undo");
  assert.equal(doc.describeHistory("undo"), "rename layer · Artwork · Rugs");
  assert.equal(doc.describeHistory("redo"), "remove layer · Artwork · Rugs");
  doc.restoreDraft("undo");
  assert.equal(doc.describeHistory("undo"), "paint · Artwork · Floor");
  assert.equal(doc.describeHistory("redo"), "rename layer · Artwork · Floor");
  doc.paintTiles("a", undefined, new Set([0]));
  assert.equal(doc.describeHistory("undo"), "erase · Artwork · Floor");
  assert.equal(doc.describeHistory("redo"), undefined);
  doc.changeActorCanvas([]);
  assert.equal(doc.describeHistory("undo"), "remove · Sprites");
  doc.restoreDraft("undo");
  assert.equal(doc.describeHistory("redo"), "remove · Sprites");
  assert.equal(doc.describeHistory("undo"), "erase · Artwork · Floor");
});

test("room context follows working IDs across refresh, rename, deletion and replacement", () => {
  const initial = decode(response);
  const [first] = initial.project.scenes;
  const id = first.id;
  first.tileLayers = [{ id: "roof", name: "Roof", tiles: [], hidden: false }];
  first.actors.push({ ...first.actors[0], id: "other" });
  const w = new Workspace(initial);
  const area = { x: 1, y: 2, width: 2, height: 3 };
  w.openScene(id, true);
  Object.assign(w.viewportCamera, { x: 52, y: 75, zoom: 7, freePan: true });
  w.sceneModes.set(id, "tileLayers");
  w.tileLayerSelections.set(id, "roof");
  w.layerScrollTops.set(id, 80);
  w.tileAreaSelections.set(id, { area, layerId: "roof" });
  w.actorSelections.set(id, ["courier", "other"]);
  w.objects.set(id, "other");
  w.desk = "world";
  const next = structuredClone(initial);
  const room = next.project.scenes[0];
  room.name = "Reed Bank";
  room.tileLayers[0].name = "Shingles";
  w.refreshSceneSnapshot(next);
  w.openScene(id, true);
  assert.equal(w.sceneMode(id), "tileLayers");
  assert.deepEqual(w.viewportCamera, { x: 52, y: 75, zoom: 7, freePan: true });
  assert.equal(w.tileLayerSelections.get(id), "roof");
  assert.equal(w.layerScrollTops.get(id), 80);
  assert.deepEqual(w.tileAreaSelections.get(id), { area, layerId: "roof" });
  assert.deepEqual(w.actorSelections.get(id), ["courier", "other"]);
  const removed = structuredClone(next);
  removed.project.scenes[0].actors.pop();
  removed.project.scenes[0].tileLayers = [];
  w.refreshSceneSnapshot(removed);
  assert.equal(w.tileLayerSelections.has(id), false);
  assert.equal(w.layerScrollTops.has(id), false);
  assert.equal(w.tileAreaSelections.has(id), false);
  assert.deepEqual(w.actorSelections.get(id), ["courier"]);
  assert.equal(w.objects.has(id), false);
  assert.equal(w.sceneMode(id), "tileLayers");
  assert.equal(w.active.canUndo, false);
  assert.equal(w.dirtySceneIds.size, 0);

  // A later scene with the same ID starts fresh by either deletion path.
  for (const external of [false, true]) {
    w.sceneModes.set(id, "sprites");
    w.actorSelections.set(id, ["courier"]);
    const deleted = structuredClone(w.snapshot);
    deleted.project.scenes = deleted.project.scenes.filter((scene) => scene.id !== id);
    if (external) w.refreshSceneSnapshot(deleted);
    else w.acceptSceneAction(deleted, id, "delete");
    w.refreshSceneSnapshot(initial);
    w.openScene(id, true);
    assert.equal(w.sceneMode(id), "blockout");
    assert.deepEqual(w.viewportCamera, { x: 0, y: 0, zoom: 0 });
    assert.equal(w.actorSelections.has(id), false);
  }
  w.active.addTileLayer("draft", "Draft");
  w.tileLayerSelections.set(id, "draft");
  w.refreshSceneSnapshot(initial);
  w.openScene(id, true);
  assert.equal(w.tileLayerSelections.get(id), "draft");
  assert.equal(w.active.canUndo, true);
});

for (const route of ["World", "snapshot refresh"]) {
  for (const target of ["marquee", "actors"]) {
    test(`${route} preserves dormant ${target} for Undo`, () => {
      const initial = decode(response);
      const [first] = initial.project.scenes;
      const id = first.id;
      first.tileLayers = [{ id: "roof", name: "Roof", tiles: [], hidden: false }];
      const w = new Workspace(initial);
      w.openScene(id, true);
      const selection = { area: { x: 1, y: 2, width: 2, height: 3 }, layerId: "roof" };
      w.tileLayerSelections.set(id, "roof");
      w.tileAreaSelections.set(id, selection);
      w.actorSelections.set(id, ["courier"]);
      if (target === "actors") w.active.changeActorCanvas([]);
      else w.active.editTileLayer({ op: "remove-layer", layerId: "roof" });
      if (route === "World") {
        w.desk = "world";
        w.openScene(id, true);
      } else w.refreshSceneSnapshot(initial);
      w.restoreSceneDraft(id, "undo");
      assert.deepEqual(w.active.scene, first);
      assert.deepEqual(w.tileAreaSelections.get(id), selection);
      assert.deepEqual(w.actorSelections.get(id), ["courier"]);
    });
  }
}
