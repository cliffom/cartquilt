import { exerciseIndependent } from "./desktop-independent.mjs";
import { exerciseProposalScope } from "./desktop-proposal-scope.mjs";
import { exerciseRecovery } from "./desktop-recovery.mjs";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { originalSheet, replacementSheet } from "./e2e/helpers/tileset.mjs";
import { withMCP } from "./e2e/helpers/mcp.mjs";
import { crossingInputs, denseCrossing } from "./fixtures/rendering-performance.mjs";

// Use the production frontend, Wails runtime and desktop handler. The test entry
// supplies fixed keyboard/button gestures and reads their rendered outcomes.
const mac = process.platform === "darwin";
const folder = await mkdtemp(join(mac ? "/tmp" : tmpdir(), "cq-live-"));
const cli = join(folder, "cartquilt-cli.exe");
let app = join(folder, "desktop.exe");
let child;
try {
  if (mac) {
    process.env.MACOSX_DEPLOYMENT_TARGET = "13.0";
    const bundle = join(folder, "Cartquilt.app");
    await cp(".local/Cartquilt.app", bundle, { recursive: true });
    app = join(bundle, "Contents/MacOS/Cartquilt");
  }
  execFileSync("go", ["build", "-tags", "release", "-o", cli, "./cmd/cartquilt"], {
    stdio: "inherit",
  });
  execFileSync("go", ["build", "-tags", "production,release,livereviewtest", "-o", app, "."], {
    cwd: resolve("cmd/cartquilt/desktop"),
    stdio: "inherit",
  });
  if (mac) execFileSync("codesign", ["--force", "--sign", "-", join(folder, "Cartquilt.app")]);
  process.env.CARTQUILT_LIVE_SOCKET = join(folder, "live.sock");
  const profile = mac
    ? { HOME: folder, CFFIXED_USER_HOME: folder }
    : { WEBVIEW2_USER_DATA_FOLDER: join(folder, "profile") };
  child = spawn(app, [], {
    cwd: folder,
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, ...profile },
  });
  let last, nativeReply;
  createInterface({ input: child.stdout }).on("line", (line) => {
    if (line.startsWith("CARTQUILT_NATIVE ")) nativeReply = JSON.parse(line.slice(17));
    if (line.startsWith("CARTQUILT_TEST ")) last = JSON.parse(line.slice(15));
  });
  const gesture = (name) => child.stdin.write(name + "\n");
  async function until(description, match, command = "status") {
    for (let i = 0; i < 100; i++) {
      assert.equal(child.exitCode, null, "desktop exited");
      gesture(command);
      await delay(150);
      if (last && match(last)) return last;
    }
    throw Error(`Timed out waiting for ${description}: ${JSON.stringify(last)}`);
  }
  async function native(command) {
    nativeReply = undefined;
    gesture(command);
    for (let i = 0; i < 100; i++) {
      await delay(100);
      if (nativeReply) return nativeReply;
    }
    throw Error("Native window did not respond to " + command);
  }
  await until("launcher", (s) => s.path === "/");
  gesture("foreground");
  await until("visible desktop window", (s) => s.visible);
  await withMCP(cli, folder, ["-mcp", "-live"], async (tool) => {
    await exerciseIndependent({ cli, folder, tool, gesture, until, native });
    await exerciseProposalScope({ cli, folder, tool, gesture, until });
    await withMCP(cli, folder, ["-mcp"], async (writer) => {
      await exerciseRecovery({ folder, tool, writer, gesture, until, native });
    });
  });
  await withMCP(cli, folder, ["-mcp", "-live"], async (tool) => {
    const path = join(folder, "River Market");
    const call = (name, args = {}) => tool(name, { path, ...args });
    const created = await call("create_project", { name: "River Market" });
    await until("created project", (s) => s.project === "River Market");
    assert.deepEqual(last.recent, { name: "River Market", path: created.path });
    const room = { width: 20, height: 18 };
    const west = await call("create_scene", {
      ...room,
      name: "West",
      baseRevision: created.revision,
    });
    await until("first room", (s) => s.scenes.includes("West"));
    await until(
      "lazy Wails scene-menu listener",
      (s) => s.nativeSceneMenuReady,
      "check-native-scene-menu",
    );
    gesture("settings");
    await until("settings modal", (s) => s.modal);
    const eastArgs = { ...room, name: "East", baseRevision: west.revision };
    await assert.rejects(call("create_scene", eastArgs), /unsaved changes/);
    gesture("cancel");
    await until("closed world settings", (s) => !s.modal);
    const east = await call("create_scene", eastArgs);
    gesture("settings");
    await until("settings modal before preview", (s) => s.modal);
    const hiddenRoom = await call("preview_blockout", {
      sceneId: east.sceneId,
      baseRevision: east.revision,
      edits: [{ op: "profile", profile: "platformer" }],
    });
    await until("deferred room refresh", (s) => s.modal && !s.previewId);
    await delay(550);
    await assert.rejects(
      call("review_proposal", { proposalId: hiddenRoom.proposalId, decision: "accept" }),
      /desktop preview/,
    );
    gesture("cancel");
    await until(
      "revealed room geometry",
      (s) =>
        !s.modal &&
        s.previewId === hiddenRoom.proposalId &&
        s.path.includes(east.sceneId) &&
        s.saveState === "Saved" &&
        s.draft === false &&
        s.decisionButtons &&
        s.lastSeen?.includes(hiddenRoom.proposalId) &&
        s.profile === "Platformer" &&
        s.toolbarVisible &&
        !s.chatInstructions,
    );
    async function acceptVisible(proposalId) {
      for (let attempt = 0; ; attempt++) {
        try {
          return await call("review_proposal", { proposalId, decision: "accept" });
        } catch (err) {
          if (!/desktop preview/.test(err.message)) throw err;
          if (attempt >= 60)
            throw Error(`Preview acknowledgement timed out: ${JSON.stringify(last)}`, {
              cause: err,
            });
          gesture("status");
          await delay(150);
        }
      }
    }
    assert.equal(last.canSaveBlockout, false);
    assert.deepEqual((await tool("desktop_session", {})).dirtySceneIds, []);
    gesture("compare-review");
    await until(
      "saved Blockout comparison",
      (s) => s.reviewId === hiddenRoom.proposalId && !s.previewId,
    );
    await assert.rejects(
      call("review_proposal", { proposalId: hiddenRoom.proposalId, decision: "accept" }),
      /desktop preview/,
    );
    assert.equal((await call("inspect_scene", { sceneId: east.sceneId })).revision, east.revision);
    gesture("compare-review");
    await until("returned to the proposed Blockout", (s) => s.previewId === hiddenRoom.proposalId);
    gesture("accept-review");
    await until(
      "returned to scene editing",
      (s) => s.canvas && !s.previewId && s.saveState === "Saved" && s.draft === false,
    );
    const manuallySaved = await call("inspect_scene", { sceneId: east.sceneId });
    assert.deepEqual(manuallySaved.scene.blockout, hiddenRoom.blockout);
    assert.equal(
      (await call("review_proposal", { proposalId: hiddenRoom.proposalId, decision: "accept" }))
        .revision,
      manuallySaved.revision,
    );
    const same = await call("preview_blockout_restore", {
      sceneId: east.sceneId,
      baseRevision: manuallySaved.revision,
      blockout: manuallySaved.scene.blockout,
    });
    await until(
      "already saved blockout stays clean",
      (s) =>
        s.previewId === same.proposalId &&
        s.saveState === "Saved" &&
        !s.canSaveBlockout &&
        s.decisionButtons,
    );
    gesture("save-shortcut");
    assert.equal((await tool("desktop_session", {})).proposalId, same.proposalId);
    gesture("dismiss-review");
    await until(
      "explicit dismissal ends review",
      (s) => s.canvas && !s.previewId && s.saveState === "Saved",
    );
    gesture("world");
    await until("live rooms", (s) => s.scenes.join(",") === "West,East");
    gesture("select");
    await until("selection", (s) => s.selected);
    gesture("open");
    await until("scene desk", (s) => s.canvas);
    const inspected = await call("inspect_scene", { sceneId: west.sceneId });
    const marker = await call("apply_blockout", {
      sceneId: west.sceneId,
      baseRevision: inspected.revision,
      edits: [
        {
          op: "place",
          kind: "checkpoint",
          label: "Pier",
          area: { x: 1, y: 1, width: 1, height: 1 },
        },
      ],
    });
    await until(
      "direct save updates the clean canvas",
      (s) => s.marker && !s.previewId && s.saveState === "Saved",
    );
    gesture("edit-marker");
    await until("editing saved marker", (s) => s.markerLabel === "Pier");
    gesture("move-marker");
    await until("picking position with unsaved label", (s) => s.picking);
    const deferred = await call("preview_blockout", {
      sceneId: east.sceneId,
      baseRevision: marker.revision,
      edits: [{ op: "profile", profile: "top-down" }],
    });
    await delay(750);
    await until(
      "marker placement survives another room's preview",
      (s) => s.picking && s.path.includes(west.sceneId) && !s.previewId,
    );
    gesture("finish-marker-pick");
    await until("preserved label", (s) => s.markerLabel === "Human label");
    await call("review_proposal", { proposalId: deferred.proposalId, decision: "dismiss" });
    gesture("cancel");
    await until("finished marker edit", (s) => !s.modal);
    gesture("paint");
    await until("local draft and undo", (s) => s.draft === true && s.undo);
    const dirty = await tool("desktop_session", {});
    assert.equal(dirty.sceneId, west.sceneId);
    assert.equal(dirty.dirty, true);
    assert.deepEqual(dirty.dirtySceneIds, [west.sceneId]);
    await assert.rejects(call("navigate_desktop", { action: "world" }), /unsaved changes/);
    assert.equal((await tool("desktop_session", {})).sceneId, west.sceneId);
    gesture("world");
    await until("West card marked", (s) => s.dirtyCards.join() === west.sceneId);
    assert.deepEqual((await tool("desktop_session", {})).dirtySceneIds, last.dirtyCards);
    gesture("select-east");
    await until("East selected", (s) => s.selectedCard === east.sceneId);
    gesture("open");
    await until("clean East scene", (s) => s.canvas && s.path.includes(east.sceneId));
    gesture("paint");
    await until("East draft", (s) => s.draft === true && s.undo);
    gesture("world");
    await until(
      "both cards marked",
      (s) => s.dirtyCards.join() === [west.sceneId, east.sceneId].join(),
    );
    assert.deepEqual((await tool("desktop_session", {})).dirtySceneIds, last.dirtyCards);
    gesture("open");
    await until("reopened East draft", (s) => s.canvas && s.path.includes(east.sceneId));
    gesture("undo");
    await until("East draft undone", (s) => s.draft === false);
    gesture("world");
    await until("only West card marked", (s) => s.dirtyCards.join() === west.sceneId);
    assert.deepEqual((await tool("desktop_session", {})).dirtySceneIds, last.dirtyCards);
    gesture("select");
    await until("West selected", (s) => s.selectedCard === west.sceneId);
    gesture("open");
    await until("reopened West draft", (s) => s.draft === true && s.path.includes(west.sceneId));
    const before = await readFile(created.path, "utf8");
    const preview = (kind) =>
      call("preview_blockout", {
        sceneId: west.sceneId,
        baseRevision: marker.revision,
        edits: [{ op: "paint", kind, area: { x: 2, y: 2, width: 1, height: 1 } }],
      });
    // A separate copy intentionally has the same project and scene IDs.
    const other = join(folder, "Other project");
    await cp(path, other, { recursive: true });
    const hidden = await tool("preview_blockout", {
      path: other,
      baseRevision: marker.revision,
      sceneId: west.sceneId,
      edits: [{ op: "profile", profile: "platformer" }],
    });
    await assert.rejects(
      tool("review_proposal", { path: other, proposalId: hidden.proposalId, decision: "accept" }),
      /matching project/,
    );
    await assert.rejects(
      call("review_proposal", { proposalId: hidden.proposalId, decision: "dismiss" }),
      /proposal changed/,
    );
    const matchesColor = (pixel, rgb) => pixel?.every((value, i) => Math.abs(value - rgb[i]) <= 2);
    const replaced = await preview("blocked");
    await until(
      "candidate terrain",
      (s) =>
        s.previewId === replaced.proposalId &&
        matchesColor(s.terrain, [223, 128, 119]) &&
        s.decisionButtons,
    );
    await assert.rejects(
      call("apply_blockout", {
        sceneId: west.sceneId,
        baseRevision: marker.revision,
        edits: [{ op: "erase", area: { x: 0, y: 0, width: 3, height: 3 } }],
      }),
      /unsaved changes/,
    );
    await until("acknowledged preview over draft", (s) =>
      s.lastSeen?.includes(replaced.proposalId),
    );
    gesture("accept-review");
    await until(
      "manual acceptance protects a local draft",
      (s) =>
        s.previewId === replaced.proposalId &&
        s.toastAlert &&
        s.reviewAlert?.includes("unsaved changes"),
    );
    assert.equal(await readFile(created.path, "utf8"), before);
    const water = await preview("water");
    await until("revised terrain", (s) => matchesColor(s.terrain, [109, 169, 199]));
    await assert.rejects(
      call("review_proposal", { proposalId: replaced.proposalId, decision: "accept" }),
    );
    gesture("narrow");
    await until(
      "narrow preview",
      (s) => s.width < 500 && !s.overflow && s.previewId === water.proposalId,
    );
    await call("review_proposal", { proposalId: water.proposalId, decision: "dismiss" });
    await until(
      "dismissed draft",
      (s) => !s.previewId && !s.proposal && s.draft === true && s.undo,
    );

    gesture("wide");
    await until("wide scene", (s) => s.width >= 1024 && s.canvas);
    assert.equal(await readFile(created.path, "utf8"), before);
    const restoreArgs = {
      baseRevision: marker.revision,
      sceneId: west.sceneId,
      blockout: water.blockout,
    };
    await assert.rejects(call("restore_scene_layer", restoreArgs), /unsaved changes/);
    const restore = await call("preview_blockout_restore", restoreArgs);
    assert.notEqual(restore.proposalId, water.proposalId);
    await until("replacement preview", (s) => matchesColor(s.terrain, [109, 169, 199]));
    await call("review_proposal", { proposalId: restore.proposalId, decision: "dismiss" });
    assert.equal(await readFile(created.path, "utf8"), before);
    const door = {
      baseRevision: marker.revision,
      sourceSceneId: west.sceneId,
      destinationSceneId: east.sceneId,
      exitName: "East gate",
      trigger: { x: 5, y: 4, width: 1, height: 1 },
      entranceName: "Arrival",
      arrival: { x: 2, y: 2 },
    };
    const stale = await call("preview_connection", door);
    await until(
      "both endpoints",
      (s) => s.proposal?.includes("East gate") && s.proposal.includes("Arrival"),
    );
    assert.equal(last.separatePane, false);
    assert.ok(last.mapMarkers >= 2);
    gesture("open");
    await until("source scene draft", (s) => s.draft === true);
    const sceneTop = last.canvasTop;
    gesture("save");
    await until(
      "conflict after local save",
      (s) => !s.stale && s.draft === false && s.canvasTop === sceneTop,
    );
    const local = await call("inspect_scene", { sceneId: west.sceneId });
    assert.deepEqual((await tool("desktop_session", {})).dirtySceneIds, []);
    assert.notEqual(local.revision, marker.revision);
    await assert.rejects(call("preview_connection", door));
    await assert.rejects(
      call("apply_blockout", {
        sceneId: west.sceneId,
        baseRevision: marker.revision,
        edits: [{ op: "erase", area: { x: 0, y: 0, width: 3, height: 3 } }],
      }),
    );
    assert.deepEqual((await call("inspect_scene", { sceneId: west.sceneId })).scene, local.scene);
    await assert.rejects(
      call("review_proposal", { proposalId: stale.proposalId, decision: "accept" }),
      /project changed on disk/,
    );
    const both = {
      ...door,
      baseRevision: local.revision,
      returnRoute: { trigger: { x: 3, y: 2 }, arrival: { x: 4, y: 4 } },
    };
    const canceled = await call("preview_connection", both);
    await until("paired preview", (s) => s.routeCount === 2 && s.mapMarkers >= 4);
    await call("review_proposal", { proposalId: canceled.proposalId, decision: "dismiss" });
    assert.equal((await call("inspect_scene", { sceneId: west.sceneId })).revision, local.revision);
    const reviewed = await call("preview_connection", both);
    await until(
      "fresh review",
      (s) => s.proposal && !s.stale && s.lastSeen?.endsWith(`/${reviewed.proposalId}/seen`),
    );
    gesture("open");
    await until("source room", (s) => s.canvas);
    gesture("paint-water");
    await until("second local draft", (s) => s.draft === true && s.undo);
    await assert.rejects(acceptVisible(reviewed.proposalId), /unsaved changes/);
    gesture("undo");
    await until("human draft cleared", (s) => s.draft === false);
    await assert.rejects(
      call("review_proposal", { proposalId: reviewed.proposalId, decision: "accept" }),
      /desktop preview/,
    );
    gesture("world");
    await until(
      "review visible again",
      (s) => s.reviewId === reviewed.proposalId && s.routeCount === 2,
    );
    gesture("compare-review");
    await until(
      "paired routes hidden for comparison",
      (s) => s.reviewId === reviewed.proposalId && !s.proposal,
    );
    await assert.rejects(
      call("review_proposal", { proposalId: reviewed.proposalId, decision: "accept" }),
      /desktop preview/,
    );
    gesture("compare-review");
    await until("both routes displayed again", (s) => s.routeCount === 2);
    gesture("accept-review");
    await until("accepted on clean map", (s) => !s.proposal && !s.reviewId);
    gesture("open");
    await until("accepted on clean scene", (s) => !s.previewId && !s.proposal && s.draft === false);
    assert.deepEqual((await call("inspect_scene", { sceneId: west.sceneId })).scene.exits, [
      reviewed.exit,
    ]);
    const receipt = await call("review_proposal", {
      proposalId: reviewed.proposalId,
      decision: "accept",
    });
    assert.equal(
      receipt.revision,
      (await call("inspect_scene", { sceneId: west.sceneId })).revision,
    );

    const previousPage = last.loaded;
    last = undefined;
    gesture("reload");
    await until("reopened scene", (s) => s.loaded !== previousPage && s.canvas && !s.proposal);
    const reopened = await call("open_project");
    assert.deepEqual(reopened.project.scenes[1].entrances, [reviewed.entrance]);
    assert.deepEqual(reopened.project.scenes[1].exits, [reviewed.returnRoute.exit]);
    assert.deepEqual(reopened.project.scenes[0].entrances, [reviewed.returnRoute.entrance]);
    const paint = await call("preview_blockout", {
      sceneId: west.sceneId,
      baseRevision: reopened.revision,
      edits: [{ op: "paint", kind: "water", area: { x: 10, y: 5, width: 1, height: 1 } }],
    });
    await until("chat review", (s) => s.previewId === paint.proposalId && s.decisionButtons);
    const decision = { proposalId: paint.proposalId, decision: "accept" };
    const accepted = await acceptVisible(paint.proposalId);
    assert.deepEqual(await call("review_proposal", decision), accepted);
    await until("chat acceptance", (s) => !s.previewId);
    const confirmed = await call("inspect_scene", { sceneId: west.sceneId });
    assert.equal(confirmed.revision, accepted.revision);
    assert.deepEqual(confirmed.scene.blockout, paint.blockout);
    const exitArgs = {
      sceneId: west.sceneId,
      baseRevision: confirmed.revision,
      exit: { ...reviewed.exit, id: "", name: "Market stairs", x: 8, y: 7 },
      returnRoute: { trigger: { x: 10, y: 3 }, arrival: { x: 8, y: 8 } },
    };
    const discarded = await call("preview_exit", exitArgs);
    await until(
      "forward and return routes",
      (s) => s.routeCount === 2 && s.mapMarkers >= 4 && !s.separatePane,
    );
    await call("review_proposal", { proposalId: discarded.proposalId, decision: "dismiss" });
    assert.equal(
      (await call("inspect_scene", { sceneId: east.sceneId })).revision,
      confirmed.revision,
    );
    const route = await call("preview_exit", exitArgs);
    const linked = await acceptVisible(route.proposalId);
    const sourceRoom = (await call("inspect_scene", { sceneId: west.sceneId })).scene;
    const destinationRoom = (await call("inspect_scene", { sceneId: east.sceneId })).scene;
    assert.deepEqual(sourceRoom.exits.at(-1), route.exit);
    assert.deepEqual(destinationRoom.entrances.at(-1), route.entrance);
    assert.deepEqual(destinationRoom.exits.at(-1), route.returnRoute.exit);
    assert.deepEqual(sourceRoom.entrances.at(-1), route.returnRoute.entrance);
    gesture("interrupt-acknowledgement");
    const transition = await call("preview_exit", {
      sceneId: west.sceneId,
      baseRevision: linked.revision,
      exit: { ...route.exit, facing: "left", velocity: "carry" },
    });
    await until(
      "transition-only edit",
      (s) =>
        s.proposal?.includes("Arrival facing · World default → left") &&
        s.proposal.includes("Arrival velocity · World default → carry"),
    );
    await until("failed preview acknowledgement", (s) => Boolean(s.proposalAlert));
    gesture("resume-acknowledgement");
    await until(
      "acknowledgement alert cleared on the same preview",
      (s) =>
        s.acknowledgedURL?.endsWith(`/${transition.proposalId}/seen`) &&
        s.proposal?.includes("World default → left") &&
        !s.proposalAlert,
    );
    const updated = await acceptVisible(transition.proposalId);
    assert.deepEqual(
      (await call("inspect_scene", { sceneId: west.sceneId })).scene.exits.at(-1),
      transition.exit,
    );
    await until("transition preview closed", (s) => !s.proposal);
    const mapTop = last.canvasTop;
    gesture("interrupt-poll");
    await until(
      "lost live connection",
      (s) => s.pollAlert && s.toastAlert && s.canvasTop === mapTop,
    );
    gesture("resume-poll");
    await until(
      "idle connection recovered",
      (s) => s.recoveredPollStatus === 204 && !s.pollAlert && s.canvasTop === mapTop,
    );
    gesture("open");
    await until("source scene for artwork", (s) => s.canvas);
    gesture("count-assets");
    await until("asset counter", (s) => s.assetRequests === 0);
    gesture("artwork");
    await until("initial artwork catalog", (s) => s.assetRequests === 1);
    gesture("focus-canvas");
    await until("keyboard focus before live save", (s) => s.canvasFocused);
    const renamed = await call("edit_scene", {
      sceneId: west.sceneId,
      baseRevision: updated.revision,
      action: "rename",
      name: "West Market",
    });
    const source = new URL("./fixtures/atlas/", import.meta.url);
    await until("remote scene rename", (s) => s.title?.includes("West Market"));
    await until(
      "restored keyboard focus after live save",
      (s) => s.canvasFocused && s.title === "West Market",
    );
    assert.equal(last.assetRequests, 1);
    const imported = await call("import_artwork", {
      baseRevision: renamed.revision,
      kind: "gbc-atlas",
      importId: "import-" + "1".repeat(32),
      pngName: "room.png",
      png: (await readFile(new URL("room.png", source))).toString("base64"),
      manifest: (await readFile(new URL("room.atlas.json", source))).toString("base64"),
    });
    await until("refreshed artwork catalog", (s) => s.assetRequests === 2);
    const allArtwork = await call("list_artwork");
    const [unused] = allArtwork.imports;
    assert.deepEqual(unused.usedBy, []);
    const filtered = await call("list_artwork", { packId: unused.packId, kind: "tile" });
    assert.deepEqual(filtered, {
      ...allArtwork,
      assets: allArtwork.assets.filter(
        ({ packId, kind }) => packId === unused.packId && kind === "tile",
      ),
    });
    gesture("filter-import-pack");
    await until("selected import pack", (s) => s.tilePack === unused.packId);
    assert.deepEqual(
      last.tilePickerIDs,
      filtered.assets.map(({ id }) => id),
    );
    const deleteImport = { packId: unused.packId, baseRevision: imported.revision };
    gesture("imported-tile-draft");
    await until("unsaved imported tile placement", (s) => s.draft && s.undo);
    await assert.rejects(call("delete_artwork_import", deleteImport), /unsaved changes/);
    assert.equal((await call("list_artwork")).revision, imported.revision);
    await until("imported tile draft preserved", (s) => s.draft);
    gesture("undo-import-draft");
    await until("imported tile draft undone", (s) => !s.draft);
    const removedImport = await call("delete_artwork_import", deleteImport);
    assert.equal(removedImport.packId, unused.packId);
    await until(
      "refreshed artwork catalog after deletion",
      (s) =>
        s.assetRequests >= 3 &&
        !s.importedTile &&
        s.tilePack === "" &&
        s.tilePickerIDs.includes("floor"),
    );
    assert.deepEqual((await call("list_artwork")).imports, []);
    const directExit = await call("edit_scene", {
      sceneId: west.sceneId,
      baseRevision: removedImport.revision,
      action: "exit",
      exit: { ...transition.exit, name: "West steps" },
    });
    const afterExit = await call("inspect_scene", { sceneId: west.sceneId });
    assert.equal(afterExit.revision, directExit.revision);
    assert.equal(afterExit.scene.exits.at(-1).name, "West steps");
    const pair = await call("apply_connection", {
      ...door,
      baseRevision: afterExit.revision,
      arrival: { x: 3, y: 3 },
      exitName: "North gate",
      entranceName: "North pier",
      trigger: { x: 4, y: 1, width: 1, height: 1 },
    });
    assert.deepEqual(
      (await call("inspect_scene", { sceneId: east.sceneId })).scene.entrances.at(-1),
      pair.entrance,
    );
    gesture("interrupt-acknowledgement");
    const externalPreview = await call("preview_blockout", {
      sceneId: west.sceneId,
      baseRevision: pair.revision,
      edits: [{ op: "profile", profile: "logo" }],
    });
    await until(
      "visible before external edit",
      (s) => s.previewId === externalPreview.proposalId && s.profile === "Logo",
    );
    await until(
      "retry toast before external save",
      (s) => s.previewId === externalPreview.proposalId && Boolean(s.proposalAlert),
    );
    await withMCP(cli, folder, ["-mcp"], async (headless) => {
      await headless("apply_blockout", {
        path,
        sceneId: west.sceneId,
        baseRevision: pair.revision,
        edits: [{ op: "profile", profile: "platformer" }],
      });
    });
    await until(
      "external save replaces preview without a chat decision",
      (s) => !s.previewId && s.profile === "Platformer" && s.saveState === "Saved",
    );
    await until(
      "stale preview retry toast cleared without a successful acknowledgement",
      (s) => !s.proposalAlert && s.profile === "Platformer" && !s.previewId,
    );
    await assert.rejects(
      call("review_proposal", { proposalId: externalPreview.proposalId, decision: "accept" }),
      /project changed on disk/,
    );
    const desk = await call("navigate_desktop", { action: "scene", sceneId: west.sceneId });
    assert.equal(desk.mode, "blockout");
    assert.equal(desk.sceneId, west.sceneId);
    const navigateWest = (mode) =>
      call("navigate_desktop", { action: "scene", sceneId: west.sceneId, mode });
    assert.equal((await navigateWest("sprites")).mode, "sprites");
    await call("navigate_desktop", { action: "world", sceneId: east.sceneId });
    const resumed = await navigateWest();
    assert.equal(resumed.mode, "sprites");
    assert.equal(resumed.revision, desk.revision);
    const explicit = await navigateWest("blockout");
    assert.equal(explicit.mode, "blockout");
    assert.equal(explicit.revision, desk.revision);
    async function capture(desk) {
      const result = await tool("capture_desktop", { path }, { raw: true });
      const png = Buffer.from(result.content.find((item) => item.type === "image").data, "base64");
      assert.equal(png.subarray(1, 4).toString(), "PNG");
      assert.equal(result.structuredContent.desk, desk);
      assert.equal(result.structuredContent.path, created.path);
      assert.ok(result.structuredContent.width > 100);
      assert.ok(result.structuredContent.height > 100);
      assert.equal(png.readUInt32BE(16), result.structuredContent.width);
      assert.equal(png.readUInt32BE(20), result.structuredContent.height);
      return png;
    }
    const sceneImage = await capture("scene");
    gesture("switch-during-capture");
    await until("canvas switch armed", (s) => s.switchDuringCapture);
    await assert.rejects(capture("scene"), /desktop view changed during capture/);
    await until("World map after switching during capture", (s) => !s.canvas);
    await call("navigate_desktop", { action: "world", sceneId: east.sceneId });
    assert.notDeepEqual(await capture("world"), sceneImage);
    const current = await call("inspect_scene", { sceneId: west.sceneId });
    const spawn = await call("apply_blockout", {
      sceneId: west.sceneId,
      baseRevision: current.revision,
      edits: [{ op: "place", kind: "player-spawn", area: { x: 9, y: 6, width: 1, height: 1 } }],
    });
    const playtestBackdrop = "rgba(12, 18, 19, 0.8)";
    await call("navigate_desktop", { action: "scene", sceneId: west.sceneId });
    await until("scene desk for editor playtest", (s) => s.canvas && s.path.includes(west.sceneId));
    gesture("play-scene");
    await until("dimmed editor-launched playtest", (s) => s.playtestViewFocused);
    assert.equal(last.playtestBackdrop, playtestBackdrop);
    assert.equal(last.playtestBlockoutOnly, false);
    gesture("close-playtest");
    await until(
      "editor appearance and focus restored after Play scene",
      (s) => !s.modal && s.playSceneFocused,
    );
    assert.equal(last.playtestBackdrop, null);

    await call("navigate_desktop", { action: "world", sceneId: east.sceneId });
    await until("World desk for live playtest", (s) => !s.canvas);
    gesture("drop-command-reply");
    await until("command retry armed", (s) => s.commandReplies?.length === 0);
    const started = await call("desktop_playtest", {
      action: "start",
      sceneId: west.sceneId,
      blockoutOnly: true,
    });
    await until("desktop command acknowledged on retry", (s) => s.commandReplies?.length === 2);
    assert.equal(last.commandReplies[0], last.commandReplies[1]);
    assert.equal(started.playtest, true);
    assert.equal(started.playtestSceneId, west.sceneId);
    assert.equal(started.playtestBlockoutOnly, true);
    await until("dimmed MCP-launched playtest", (s) => s.playtestViewFocused);
    assert.equal(last.playtestBlockoutOnly, true);
    assert.equal(last.playtestBackdrop, playtestBackdrop);
    await assert.rejects(
      call("edit_scene", {
        sceneId: west.sceneId,
        baseRevision: spawn.revision,
        action: "rename",
        name: "West",
      }),
      /Stop the desktop playtest/,
    );
    const blockoutStatus = await call("desktop_playtest", { action: "status" });
    assert.equal(blockoutStatus.playtest, true);
    assert.equal(blockoutStatus.playtestBlockoutOnly, true);
    gesture("playtest-artwork");
    await until("switched to Artwork with the view menu", (s) => s.playtestBlockoutOnly === false);
    assert.equal(
      (await call("desktop_playtest", { action: "status" })).playtestBlockoutOnly,
      false,
    );
    const stopped = await call("desktop_playtest", { action: "stop" });
    assert.equal(stopped.playtest, false);
    assert.equal(stopped.playtestBlockoutOnly, undefined);
    assert.equal(stopped.desk, "world");
    await until(
      "editor appearance and focus restored after live stop",
      (s) => !s.modal && s.playWorldFocused,
    );
    assert.equal(last.playtestBackdrop, null);

    await call("navigate_desktop", { action: "scene", sceneId: west.sceneId });
    await until("scene desk for live playtest", (s) => s.canvas && s.path.includes(west.sceneId));
    await call("desktop_playtest", { action: "start" });
    await until("dimmed live playtest on the Scene desk", (s) => s.playtestViewFocused);
    assert.equal(last.playtestBackdrop, playtestBackdrop);
    assert.equal((await call("desktop_playtest", { action: "stop" })).desk, "scene");
    await until("Scene desk focus after live stop", (s) => !s.modal && s.playSceneFocused);
    assert.equal(last.playtestBackdrop, null);

    const renamedAfterPlaytest = await call("edit_scene", {
      sceneId: west.sceneId,
      baseRevision: spawn.revision,
      action: "rename",
      name: "West",
    });
    assert.equal(
      renamedAfterPlaytest.project.scenes.find(({ id }) => id === west.sceneId).name,
      "West",
    );

    await call("navigate_desktop", { action: "world" });
    const roomId = "migration-room";
    const batch = await call("create_scene_batch", {
      baseRevision: renamedAfterPlaytest.revision,
      scenes: [
        {
          id: roomId,
          name: "Migration room",
          width: 4,
          height: 4,
          world: { x: 1600, y: 900 },
          entrances: [{ id: "migration-landing", name: "Migration landing", x: 1, y: 2 }],
        },
      ],
      existingSceneConnections: [
        {
          sceneId: west.sceneId,
          exits: [
            {
              id: "migration-door",
              name: "Migration door",
              x: 15,
              y: 16,
              width: 1,
              height: 1,
              destination: { sceneId: roomId, entranceId: "migration-landing" },
            },
          ],
        },
      ],
    });
    await until(
      "MCP-imported room and connection on the open World map",
      (s) =>
        s.mapPositions?.[roomId]?.[0] === 1600 &&
        s.mapConnections.includes("West · Migration door → Migration room · Migration landing"),
    );
    const originalWest = last.mapPositions[west.sceneId];
    const layout = await call("arrange_world", {
      baseRevision: batch.revision,
      sceneIds: [roomId],
    });
    const { x, y } = layout.project.scenes.find(({ id }) => id === roomId).world;
    assert.notDeepEqual([x, y], [1600, 900]);
    await until("MCP-arranged room on the open World map", (s) => {
      const position = s.mapPositions?.[roomId];
      return position?.[0] === x && position[1] === y;
    });
    assert.deepEqual(last.mapPositions[west.sceneId], originalWest);

    await call("navigate_desktop", { action: "scene", sceneId: roomId });
    await until(
      "empty scene before MCP grid import",
      (s) => s.canvas && s.path.includes(roomId) && !s.marker,
    );
    await call("import_blockout_grid", {
      sceneId: roomId,
      baseRevision: layout.revision,
      grid: {
        rows: ["....", ".R..", "....", "...."],
        legend: { ".": {}, R: { marker: "reward", label: "Imported reward" } },
      },
    });
    await until(
      "MCP-imported grid marker on the open Scene desk",
      (s) => s.canvas && s.path.includes(roomId) && s.marker === "Imported reward (1, 1)",
    );

    {
      const inspect = () => call("inspect_scene", { sceneId: roomId });
      const change = (baseRevision, edit) =>
        call("edit_scene", {
          sceneId: roomId,
          baseRevision,
          action: "artwork",
          artwork: { op: "edit-actors", actorChanges: [{ actorId: "courier", ...edit }] },
        });
      const actor = {
        id: "courier",
        name: "Courier",
        sprite: "starter:courier",
        x: 8,
        y: 8,
        width: 12,
        height: 16,
      };
      const inserted = await change((await inspect()).revision, { op: "insert", actor });
      await call("navigate_desktop", { action: "scene", sceneId: roomId, mode: "sprites" });
      await until("saved actor row", (s) => s.courier);
      gesture("select-courier");
      await until("selected courier", (s) => s.actorX === "8" && !s.draft);
      assert.equal((await tool("desktop_session", {})).actorSelection, undefined);
      gesture("foreground");
      await until("visible actor inspector", (s) => s.visible && s.courier);
      gesture("share-actors");
      await until("actor sharing enabled", (s) => s.actorShared);
      const shared = (await tool("desktop_session", {})).actorSelection;
      assert.deepEqual(shared.actorIds, ["courier"]);
      assert.deepEqual(shared.bounds, { x: 8, y: 8, width: 12, height: 16 });
      assert.equal(shared.revision, inserted.revision);
      const suggestion = (action, args) =>
        call("review_actor_move", {
          sceneId: roomId,
          baseRevision: shared.revision,
          generation: shared.generation,
          action,
          ...args,
        });
      const offset = { x: 1, y: 0 };
      const first = await suggestion("preview", { offset });
      await until(
        "Live actor move",
        (s) => first.actorReviewId && s.actorReview === first.actorReviewId && !s.draft,
      );
      await suggestion("dismiss", { reviewId: first.actorReviewId });
      await until("actor dismissal", (s) => !s.actorReview && s.actorShared && !s.draft);
      const next = await suggestion("preview", { offset });
      await until(
        "new actor move",
        (s) => next.actorReviewId && s.actorReview === next.actorReviewId,
      );
      await assert.rejects(suggestion("stage", { reviewId: first.actorReviewId }), /suggestion/);
      await suggestion("stage", { reviewId: next.actorReviewId });
      await until(
        "one local sprite draft",
        (s) => s.actorX === "9" && s.draft && s.undo && !s.actorShared,
      );
      assert.equal((await inspect()).revision, inserted.revision);
      gesture("undo");
      await until("undo shared draft", (s) => s.actorX === "8" && !s.draft);
      await assert.rejects(suggestion("preview", { offset }), /selection changed/);
      gesture("move-courier-pixel");
      await until("typed coordinate", (s) => s.actorX === "9");
      gesture("check-actor-close");
      await until("close checks unfinished input", (s) => s.actorCloseGuarded && s.draft);
      const move = { op: "move", position: { x: 10, y: 8 } };
      await assert.rejects(change(inserted.revision, move), /unsaved changes/);
      gesture("reverse-step");
      await until(
        "unfinished input equal to the saved value",
        (s) => s.actorX === "8" && s.pendingActorInput,
      );
      await assert.rejects(change(inserted.revision, move), /unsaved changes/);
      gesture("cancel-courier-pixel");
      await until(
        "canceled field input",
        (s) => s.actorX === "8" && !s.pendingActorInput && !s.draft,
      );
      gesture("check-actor-close");
      await until("canceled input releases close", (s) => s.actorCloseGuarded === false);
      gesture("move-courier-pixel");
      await until("second pixel step", (s) => s.actorX === "9" && s.pendingActorInput);
      gesture("apply-courier-pixel");
      await until("pixel adjustment in sprite draft", (s) => s.actorX === "9" && s.draft && s.undo);
      await assert.rejects(change(inserted.revision, move), /unsaved changes/);
      assert.equal((await inspect()).revision, inserted.revision);
      await until("local actor draft retained", (s) => s.actorX === "9" && s.draft);
      gesture("save-sprites");
      await until("human sprite save", (s) => s.actorX === "9" && !s.draft);
      const saved = await inspect();
      assert.deepEqual(saved.scene.actors, [{ ...actor, x: 9 }]);
      const movedActor = await change(saved.revision, move);
      await until("live pixel edit by ID", (s) => s.actorX === "10" && !s.draft);
      const receipt = movedActor.actorReceipts[0];
      assert.equal(receipt.origin, "Live MCP");
      assert.equal(receipt.effects[0].actorId, "courier");
      gesture("inspect-actor-receipt");
      await until(
        "identified Live sprite change",
        (s) =>
          s.actorReceipt?.includes("Live MCP") &&
          s.actorReceipt.includes(receipt.id) &&
          s.actorReceipt.includes("(9, 8) px") &&
          s.actorReceipt.includes("(10, 8) px"),
      );
      gesture("revert-actor-change");
      await until(
        "editor reversal keeps inspector selection",
        (s) => s.hasReversal && s.actorX === "9" && !s.draft && !s.actorReceipt,
      );
      const retry = await call("revert_actor_change", {
        sceneId: roomId,
        receiptId: receipt.id,
        baseRevision: movedActor.revision,
      });
      assert.equal(retry.actorHistoryReplayed, true);
      assert.deepEqual((await inspect()).scene.actors, saved.scene.actors);
      const reversal = retry.actorReceipts[0];
      assert.equal(reversal.reverts, receipt.id);
      assert.equal(reversal.origin, "Editor");
      const repeated = await call("revert_actor_change", {
        sceneId: roomId,
        receiptId: reversal.id,
        baseRevision: retry.revision,
      });
      assert.deepEqual(repeated.project, movedActor.project);
      await until("Live reversal refreshes selected actor", (s) => s.actorX === "10" && !s.draft);
    }

    {
      const ladderPath = join(folder, "Ladder Works");
      const ladder = (name, args = {}) => tool(name, { path: ladderPath, ...args });
      const ladderProject = await ladder("create_project", { name: "Ladder Works" });
      const lower = "lower";
      const upper = "upper";
      const rooms = await ladder("create_scene_batch", {
        baseRevision: ladderProject.revision,
        scenes: [
          { id: lower, name: "Lower", width: 20, height: 14, sceneType: "platformer" },
          { id: upper, name: "Upper", width: 20, height: 14, sceneType: "platformer" },
        ],
      });
      const imported = await ladder("import_artwork", {
        baseRevision: rooms.revision,
        importId: "import-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        kind: "tiled",
        pngName: "Rungs.png",
        png: originalSheet,
        manifestName: "rungs.tsx",
        manifest: Buffer.from(
          '<tileset name="Rungs" tilewidth="8" tileheight="8" tilecount="2" columns="2"><image source="Rungs.png"/></tileset>',
        ).toString("base64"),
      });
      const pack = imported.project.artworkImports[0];
      const area = { x: 2, y: 2, width: 1, height: 3 };
      let revision = imported.revision;
      const layerIds = [];
      for (const sceneId of [lower, upper]) {
        const layer = await ladder("edit_scene", {
          sceneId,
          baseRevision: revision,
          action: "artwork",
          artwork: { op: "add-layer", name: "Rungs" },
        });
        const layerId = layer.project.scenes.find(({ id }) => id === sceneId).tileLayers.at(-1).id;
        layerIds.push(layerId);
        const painted = await ladder("edit_scene", {
          sceneId,
          baseRevision: layer.revision,
          action: "artwork",
          artwork: { op: "paint", layerId, tile: pack.assets[0].id, area },
        });
        revision = painted.revision;
      }

      // A separate headless save must reach the open World with no desktop change token.
      const cameraBefore = await ladder("navigate_desktop", { action: "world", sceneId: lower });
      assert.equal(cameraBefore.sceneId, lower);
      await until("World for external saves", (s) => s.selectedCard === lower && !s.canvas);
      const worldCamera = last.worldCamera;
      await withMCP(cli, folder, ["-mcp"], async (headless) => {
        const created = await headless("create_scene", {
          path: ladderPath,
          baseRevision: revision,
          name: "Side room",
          width: 12,
          height: 10,
        });
        revision = created.revision;
        await until("externally created room", (s) => s.scenes.includes("Side room"));
        assert.equal(last.worldCamera, worldCamera);
        assert.equal(last.selectedCard, lower);

        const before = last.mapPositions[lower];
        gesture("move-map-preview");
        await until("unsaved card move", (s) => s.mapPositions[lower]?.[0] === before[0] + 16);
        const moved = await headless("edit_scene", {
          path: ladderPath,
          sceneId: lower,
          baseRevision: revision,
          action: "position",
          world: { x: 112, y: 64 },
        });
        revision = moved.revision;
        await until("external map conflict", (s) => s.externalReview);
        const reported = await tool("desktop_session", {});
        assert.equal(reported.externalRevision, revision);
        assert.deepEqual(
          reported.externalChanges.find((change) => change.sceneId === lower).overlaps,
          ["map position"],
        );
        assert.deepEqual(last.mapPositions[lower], [before[0] + 16, before[1]]);
        await ladder("review_world_changes", {
          externalRevision: revision,
          decision: "use-saved-positions",
        });
        await until(
          "resolved map position",
          (s) => !s.externalReview && s.mapPositions[lower]?.[0] === 112,
        );
      });

      await ladder("navigate_desktop", { action: "scene", sceneId: lower, mode: "tileLayers" });
      await until(
        "original imported pixel in open Artwork",
        (s) => s.terrain?.join() === "255,0,0",
      );
      gesture("zoom-scene");
      await until(
        "zoomed Artwork pixel",
        (s) => s.sceneCamera?.[2] > 320 && s.terrain?.join() === "255,0,0",
      );
      const sceneCamera = last.sceneCamera;
      const tilesetPreview = () =>
        ladder("preview_tileset_update", {
          baseRevision: revision,
          packId: pack.id,
          png: replacementSheet,
        });
      const preview = await tilesetPreview();
      assert.deepEqual(preview.changes, [
        {
          tileId: pack.assets[0].id,
          cell: { x: 0, y: 0 },
          scenes: [
            { id: lower, name: "Lower" },
            { id: upper, name: "Upper" },
          ],
        },
      ]);
      await until(
        "visible tileset preview",
        (s) =>
          s.tilesetReview?.includes("Lower, Upper") && s.lastSeen?.includes(preview.proposalId),
      );
      await ladder("review_proposal", { proposalId: preview.proposalId, decision: "dismiss" });
      await until(
        "dismissed tileset preview",
        (s) => !s.tilesetReview && s.terrain?.join() === "255,0,0",
      );
      assert.equal((await ladder("inspect_scene", { sceneId: lower })).revision, revision);
      const apply = await tilesetPreview();
      await until("replacement tileset acknowledged", (s) =>
        s.lastSeen?.includes(apply.proposalId),
      );
      revision = (
        await ladder("review_proposal", { proposalId: apply.proposalId, decision: "accept" })
      ).revision;
      await until(
        "updated pixel on the same canvas",
        (s) => !s.tilesetReview && s.terrain?.join() === "0,255,0",
      );
      assert.deepEqual(last.sceneCamera, sceneCamera);

      revision = (
        await ladder("apply_blockout", {
          sceneId: lower,
          baseRevision: revision,
          edits: [{ op: "paint", kind: "climb", area }],
        })
      ).revision;
      const moved = await ladder("move_artwork_and_terrain", {
        sceneId: lower,
        baseRevision: revision,
        layerId: layerIds[0],
        area,
        offset: { x: 1, y: 0 },
      });
      assert.ok(moved.dirtySceneIds.includes(lower));
      await until(
        "combined draft and moved canvas pixels",
        (s) =>
          s.draft &&
          s.undo &&
          s.ladderDestination?.some((channel) => channel > 0) &&
          s.terrain?.join() === "0,0,0",
      );
      gesture("undo");
      await until(
        "one Undo restores the combined draft",
        (s) =>
          !s.draft &&
          s.terrain?.some((channel) => channel > 0) &&
          s.ladderDestination?.join() === "0,0,0",
      );
      assert.equal((await ladder("inspect_scene", { sceneId: lower })).revision, revision);

      const artwork = await ladder("import_artwork", {
        baseRevision: revision,
        importId: "import-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        kind: "tiled",
        pngName: "roads.png",
        manifestName: "roads.tsx",
        png: (await readFile("tests/fixtures/tiled-terrain/roads.png")).toString("base64"),
        manifest: (await readFile("tests/fixtures/tiled-terrain/roads.tsx")).toString("base64"),
      });
      revision = artwork.revision;
      async function editLayer(artwork) {
        const result = await ladder("edit_scene", {
          sceneId: lower,
          baseRevision: revision,
          action: "artwork",
          artwork,
        });
        revision = result.revision;
        return result.project.scenes.find(({ id }) => id === lower).tileLayers;
      }
      const cap = (await editLayer({ op: "add-layer", name: "Canopy" })).at(-1).id;
      await editLayer({
        op: "paint",
        layerId: cap,
        tile: "wall",
        area: { x: 4, y: 4, width: 4, height: 2 },
      });
      const args = {
        sceneId: lower,
        layerId: layerIds[0],
        terrain: {
          setId: artwork.project.artworkImports[1].terrainSets[0].id,
          color: 1,
          area: { x: 5, y: 5, width: 3, height: 1 },
        },
      };
      const previewStroke = () => ladder("preview_terrain", { ...args, baseRevision: revision });
      const paintPixels = ["120,80,170", "155,115,58"];
      await ladder("navigate_desktop", { action: "scene", sceneId: lower, mode: "blockout" });
      await until("Blockout mode before review", (s) => s.profile === "Platformer");
      gesture("paint-water");
      await until("local draft before terrain review", (s) => s.draft && s.undo);
      gesture("hold-terrain-images");
      const dismissed = await previewStroke();
      await until(
        "terrain proposal waits for its tile images",
        (s) => s.previewId === dismissed.proposalId && s.pendingTerrainImages > 0,
      );
      assert.ok(!last.lastSeen?.includes(dismissed.proposalId));
      await assert.rejects(
        ladder("review_proposal", { proposalId: dismissed.proposalId, decision: "accept" }),
        /desktop preview/,
      );
      gesture("release-terrain-images");
      await until(
        "terrain variants in the live canvas",
        (s) =>
          s.previewId === dismissed.proposalId &&
          s.lastSeen?.includes(dismissed.proposalId) &&
          s.roadPixels?.join("/") === paintPixels.join("/"),
      );
      gesture("terrain-context");
      await until(
        "upper artwork can be restored without changing the candidate",
        (s) => s.contextTerrain && s.roadPixels?.join("/") !== paintPixels.join("/"),
      );
      gesture("terrain-context");
      await until(
        "target layer is visible again",
        (s) => !s.contextTerrain && s.roadPixels?.join("/") === paintPixels.join("/"),
      );
      gesture("compare-terrain");
      await until(
        "saved artwork comparison",
        (s) => s.compareTerrain && s.roadPixels?.join("/") !== paintPixels.join("/"),
      );
      gesture("compare-terrain");
      await until(
        "back to the Terrain candidate",
        (s) =>
          !s.compareTerrain &&
          s.previewId === dismissed.proposalId &&
          s.roadPixels?.join("/") === paintPixels.join("/"),
      );
      await assert.rejects(
        ladder("review_proposal", { proposalId: dismissed.proposalId, decision: "accept" }),
        /unsaved changes/,
      );
      await ladder("review_proposal", { proposalId: dismissed.proposalId, decision: "dismiss" });
      await until("draft retained after dismissing Terrain", (s) => !s.previewId && s.draft);
      assert.equal((await ladder("inspect_scene", { sceneId: lower })).revision, revision);
      gesture("blockout");
      await until(
        "original undo after Terrain review",
        (s) => s.profile === "Platformer" && s.undo,
      );
      gesture("undo");
      await until("draft undone after Terrain review", (s) => !s.draft);
      await editLayer({ op: "remove-layer", layerId: cap });

      await withMCP(cli, folder, ["-mcp"], async (call) => {
        const headless = (name, args) => call(name, { path: ladderPath, ...args });
        const stale = await previewStroke();
        const other = await headless("edit_scene", {
          sceneId: upper,
          baseRevision: revision,
          action: "rename",
          name: "Upper landing",
        });
        revision = other.revision;
        await assert.rejects(
          ladder("review_proposal", { proposalId: stale.proposalId, decision: "accept" }),
          /project changed on disk/i,
        );
        const baseline = await headless("preview_terrain", { ...args, baseRevision: revision });
        const visible = await previewStroke();
        assert.deepEqual(visible.layer, baseline.layer);
        const weighted = artwork.project.artworkImports[1].assets.find(
          ({ tiled }) => tiled?.id === 5,
        );
        assert.deepEqual(visible.layer.terrainPlacements[0].cells, weighted.tiled.cells);
        await until(
          "fresh terrain candidate acknowledged",
          (s) => s.previewId === visible.proposalId && s.lastSeen?.includes(visible.proposalId),
        );
        gesture("compare-review");
        await until("saved terrain excludes candidate", (s) => s.compareTerrain && !s.previewId);
        await assert.rejects(
          ladder("review_proposal", { proposalId: visible.proposalId, decision: "accept" }),
          /desktop preview/,
        );
        gesture("compare-review");
        await until(
          "painted terrain for explicit acceptance",
          (s) => s.terrainPainted === visible.proposalId,
        );
        gesture("accept-review");
        await until("accepted terrain", (s) => !s.reviewId && !s.previewId);
        revision = (
          await ladder("review_proposal", { proposalId: visible.proposalId, decision: "accept" })
        ).revision;
        await until(
          "accepted terrain stroke persists on the canvas",
          (s) => !s.previewId && s.roadPixels?.join("/") === paintPixels.join("/"),
        );
        const result = await headless("open_project", {});
        assert.equal(result.revision, revision);
        assert.deepEqual(
          result.project.scenes.find(({ id }) => id === lower).tileLayers[0],
          baseline.layer,
        );
        const larger = await ladder("edit_scene", {
          sceneId: upper,
          baseRevision: revision,
          action: "resize",
          size: { width: 192, height: 120, anchor: "top-left" },
        });
        revision = larger.revision;
        const fillArgs = {
          sceneId: upper,
          baseRevision: larger.revision,
          layerId: layerIds[1],
          terrain: {
            setId: args.terrain.setId,
            color: 1,
            fill: {
              seed: { x: 161, y: 97 },
              bounds: { x: 160, y: 96, width: 4, height: 2 },
            },
          },
        };
        const distant = await ladder("preview_terrain", fillArgs);
        assert.deepEqual(distant.layer, (await headless("preview_terrain", fillArgs)).layer);
        await until(
          "distant terrain fits the independent preview camera",
          (s) =>
            s.terrainPainted === distant.proposalId &&
            s.lastSeen?.includes(distant.proposalId) &&
            s.sceneCamera?.[0] > 400 &&
            s.sceneCamera?.[1] > 200,
        );
        await ladder("review_proposal", { proposalId: distant.proposalId, decision: "dismiss" });

        const tiles = join(ladderPath, "assets", "tiles");
        await mkdir(tiles, { recursive: true });
        const contextFile = join(tiles, "terrain-context.png");
        await cp("web/static/starter/wall.png", contextFile);
        const context = (await editLayer({ op: "add-layer", name: "Lower artwork" })).at(-1).id;
        await editLayer({ op: "lower-layer", layerId: context });
        await editLayer({
          op: "paint",
          layerId: context,
          tile: "tile:terrain-context.png",
          area: { x: 4, y: 4, width: 4, height: 2 },
        });
        await rm(contextFile);
        const eraseArgs = {
          ...args,
          baseRevision: revision,
          terrain: {
            setId: args.terrain.setId,
            color: 0,
            selection: { x: 4, y: 4, width: 4, height: 2 },
          },
        };
        const erase = await ladder("preview_terrain", eraseArgs);
        assert.deepEqual(erase.layer, (await headless("preview_terrain", eraseArgs)).layer);
        await until(
          "missing existing artwork does not block an erase review",
          (s) => s.terrainPainted === erase.proposalId && s.lastSeen?.includes(erase.proposalId),
        );
        await ladder("review_proposal", { proposalId: erase.proposalId, decision: "accept" });
      });
    }
  });
  await withMCP(cli, folder, ["-mcp", "-live"], async (call) => {
    const path = join(folder, "Cell review");
    const project = await call("create_project", { path, name: "Cell review" });
    await until("Blockout resolution project", (state) => state.project === "Cell review");
    const room = { width: 20, height: 18 };
    const created = await call("create_scene", {
      path,
      ...room,
      name: "Brook",
      baseRevision: project.revision,
    });
    await until("Blockout resolution room", (state) => state.scenes.includes("Brook"));
    const target = { path, sceneId: created.sceneId };
    await call("navigate_desktop", { ...target, action: "scene", mode: "blockout" });
    const saved = await call("apply_blockout", {
      ...target,
      baseRevision: created.revision,
      edits: [{ op: "paint", kind: "water", area: { x: 2, y: 2, width: 2, height: 1 } }],
    });
    const visible = (rgb) => (state) =>
      state.canvas &&
      state.terrain?.every((value, i) => Math.abs(value - rgb[i]) <= 2) &&
      state.saveState === "Saved" &&
      !state.draft &&
      !state.undo;
    await until("saved water before resolution", visible([109, 169, 199]));
    const input = {
      ...target,
      ...room,
      projectId: created.project.id,
      baseRevision: saved.revision,
      baseline: { profile: "top-down" },
      draft: {
        profile: "top-down",
        terrain: [{ x: 2, y: 2, width: 1, height: 1, kind: "blocked" }],
      },
    };
    const { comparison } = await call("resolve_blockout", input);
    assert.equal(comparison.savedOnly, 1);
    assert.equal(comparison.conflicts.length, 1);
    const result = await call("resolve_blockout", {
      ...input,
      commit: true,
      choices: [{ x: 2, y: 2, side: "draft" }],
    });
    await until("Live resolution repainted without local Undo", visible([223, 128, 119]));
    assert.equal((await call("desktop_session", {})).revision, result.saved.revision);
    assert.deepEqual((await call("inspect_scene", target)).scene.blockout, result.saved.blockout);
  });
  const crossing = join(folder, "Dense Crossing");
  await cp("tests/fixtures/lockkeepers-crossing", crossing, { recursive: true });
  const manifest = join(crossing, "project.json");
  const project = JSON.parse(await readFile(manifest, "utf8"));
  denseCrossing(project);
  await writeFile(manifest, JSON.stringify(project));
  await withMCP(cli, folder, ["-mcp", "-live"], async (call) => {
    const loaded = await call("open_project", { path: crossing });
    await until("connected performance fixture", (s) => s.scenes.includes("Lock chamber 2"));
    const expected = await call("playtest", {
      path: crossing,
      sceneId: project.scenes[0].id,
      baseRevision: loaded.revision,
      inputs: crossingInputs,
      replay: true,
    });
    assert.deepEqual(
      expected.events.map(({ tick }) => tick),
      [236, 472],
    );
    gesture("wide");
    gesture("rendering-record");
    const check = (description, match) => until(description, match, "rendering-status");
    await check("connected Play view", (s) => s.surface?.join() === "192,176");
    gesture("rendering-start-recording");
    await check("recording", (s) => s.mode === "recording");
    gesture("rendering-first-span");
    gesture("rendering-cross");
    await check("first arrival at tick 236", (s) => s.ticks === 236 && s.room === "Lock chamber 1");
    gesture("rendering-cross");
    await check(
      "second arrival at tick 472",
      (s) => s.ticks === 472 && s.room === "Lock chamber 2",
    );
    gesture("rendering-finish-route");
    await check("recorded 592 ticks", (s) => s.ticks === 592);
    gesture("rendering-close-recording");
    await check("recording closed", (s) => !s.mode);
    gesture("rendering-open");
    await check("open replay", (s) => s.room === "Sluice Walk" && s.mode === "live");
    gesture("rendering-replay");
    await check("timed replay result", (s) => s.result);
    assert.equal(last.mode, "complete", JSON.stringify(last));
    assert.equal(last.ticks, expected.ticks);
    assert.equal(last.arrival, expected.events.at(-1).message);
    assert.deepEqual(last.position, [expected.player.x, expected.player.y].map(Math.round));
    console.log(
      JSON.stringify({ benchmark: "packaged-play", platform: process.platform, ...last }),
    );
  });
  console.log("Packaged live review passed", process.platform);
} finally {
  if (child) {
    const closed = new Promise((resolve) => child.once("close", resolve));
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await closed;
    }
  }
  // WebView2 child processes can briefly retain profile files after the host exits.
  await rm(folder, { recursive: true, force: true, maxRetries: 10 });
}
