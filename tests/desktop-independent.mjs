import assert from "node:assert/strict";
import { cp, readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { originalSheet, replacementSheet } from "./e2e/helpers/tileset.mjs";
import { withMCP } from "./e2e/helpers/mcp.mjs";

export async function exerciseIndependent({ cli, folder, tool, gesture, until, native }) {
  const evidence = join(".local", "live-recovery");
  await mkdir(evidence, { recursive: true });
  async function capture(step) {
    const { image } = await native("capture-workbench");
    await writeFile(join(evidence, "independent-" + step + ".png"), Buffer.from(image, "base64"));
  }
  const reference = join(folder, "reference");
  let sceneId, baseRevision;
  await withMCP(cli, folder, ["-mcp"], async (writer) => {
    const project = await writer("create_project", { path: reference, name: "Private paint" });
    const room = await writer("create_scene", {
      path: reference,
      name: "Brook",
      width: 20,
      height: 18,
      baseRevision: project.revision,
    });
    const saved = await writer("edit_scene", {
      path: reference,
      sceneId: room.sceneId,
      baseRevision: room.revision,
      action: "artwork",
      artwork: { op: "add-layer", name: "Ground" },
    });
    sceneId = room.sceneId;
    baseRevision = saved.revision;
  });
  for (const entry of ["editor", "chat"]) {
    const path = join(folder, "private-" + entry);
    await cp(reference, path, { recursive: true });
    const target = { path, sceneId };
    const read = () => readFile(join(path, "cartquilt.json"));
    const digest = async () =>
      createHash("sha256")
        .update(await read())
        .digest("hex");
    assert.equal(await digest(), baseRevision);
    await tool("open_project", { path });
    await until(
      "private room",
      (s) =>
        s.project === "Private paint" && s.recent?.path.includes("private-" + entry) && !s.draft,
    );
    gesture("foreground");
    await until("visible private room", (s) => s.visible);
    await tool("navigate_desktop", { ...target, action: "scene", mode: "tileLayers" });
    await until("Artwork", (s) => s.activeMode === "Artwork" && s.tilePickerIDs.includes("rug"));
    gesture("dense-paint-rug");
    const initial = await until("rug", (s) => s.artworkDraft && s.undo);
    const edits = [{ op: "paint", kind: "water", area: { x: 12, y: 4, width: 1, height: 1 } }];
    const overlap = await tool("preview_blockout", {
      ...target,
      baseRevision,
      edits: [{ ...edits[0], area: { x: 0, y: 0, width: 1, height: 1 } }],
    });
    await until("overlap reviewed", (s) => s.lastSeen?.includes(overlap.proposalId));
    const blocked = { path, proposalId: overlap.proposalId, decision: "accept" };
    if (entry === "editor") {
      gesture("accept-review");
      await until("overlap refused", (s) => s.reviewAlert?.includes("unsaved changes"));
      await capture("overlap");
    } else await assert.rejects(tool("review_proposal", blocked), /unsaved changes/);
    assert.equal(await digest(), baseRevision);
    const dismiss = { ...blocked, decision: "dismiss" };
    const dismissed = await tool("review_proposal", dismiss);
    assert.deepEqual(await tool("review_proposal", dismiss), dismissed);
    await assert.rejects(tool("review_proposal", blocked), /proposal changed/);
    await until("dismissal retained paint", (s) => !s.reviewId && s.artworkDraft && s.undo);
    assert.equal(await digest(), baseRevision);
    const twin = path + "-expected";
    await cp(reference, twin, { recursive: true });
    const { proposalId } = await tool("preview_blockout", { ...target, baseRevision, edits });
    await until("review", (s) => s.lastSeen?.includes(proposalId));
    const decide = (decision) => tool("review_proposal", { path, proposalId, decision });
    if (entry === "editor") {
      await capture("review");
      gesture("lose-acceptance");
      gesture("accept-review");
      await until("editor approved despite lost reply", (s) => !s.reviewId && s.lostAcceptance);
    }
    const receipt = await decide("accept");
    assert.deepEqual(await decide("accept"), receipt);
    await assert.rejects(decide("dismiss"), /proposal changed/);
    const returned = await until(
      "private draft after approval",
      (s) => !s.reviewId && s.activeMode === "Artwork" && s.artworkDraft && s.undo,
    );
    if (entry === "editor") await capture("accepted");
    assert.equal(returned.undoTarget, initial.undoTarget);
    assert.deepEqual(returned.sceneCamera, initial.sceneCamera);
    assert.deepEqual((await tool("desktop_session", {})).dirtySceneIds, [sceneId]);
    assert.equal(await digest(), receipt.revision);
    await withMCP(cli, folder, ["-mcp"], async (writer) => {
      const expected = await writer("apply_blockout", { path: twin, baseRevision, sceneId, edits });
      assert.equal(expected.revision, receipt.revision);
      assert.deepEqual(await read(), await readFile(join(twin, "cartquilt.json")));
      const reopened = await writer("inspect_scene", target);
      assert.equal(reopened.revision, receipt.revision);
      assert.deepEqual(reopened.scene.tileLayers[0].tiles, []);
      const archive = await tool("export_scene", {
        ...target,
        baseRevision: receipt.revision,
        format: "tiled",
      });
      const files = unzipSync(Buffer.from(archive.zip, "base64"));
      const map = JSON.parse(Buffer.from(files[sceneId + ".tmj"]).toString());
      assert.ok(
        map.layers.find((layer) => layer.name === "Ground").data.every((cell) => cell === 0),
      );
    });
    gesture("undo");
    await until("undo", (s) => !s.draft);
    gesture("dense-redo");
    await until("redo", (s) => s.artworkDraft);
    gesture("dense-save");
    await until("save", (s) => !s.draft);
    const saved = await tool("inspect_scene", target);
    assert.equal(await digest(), saved.revision);
    assert.notEqual(saved.revision, receipt.revision);
    assert.deepEqual(saved.scene.blockout.terrain, [{ kind: "water", ...edits[0].area }]);
    const tiles = saved.scene.tileLayers[0].tiles;
    assert.deepEqual(tiles, [{ x: 0, y: 0, width: 1, height: 1, tile: "rug" }]);
    console.log("Independent", entry, baseRevision, receipt.revision, saved.revision, tiles);

    // Only the private layer references the tile, so another process can
    // legally delete the pack or replace its pixels under the same ID.
    const imported = await tool("import_artwork", {
      path,
      baseRevision: saved.revision,
      importId: "import-" + "c".repeat(32),
      kind: "tiled",
      pngName: "Rungs.png",
      png: originalSheet,
      manifestName: "rungs.tsx",
      manifest: Buffer.from(
        '<tileset name="Rungs" tilewidth="8" tileheight="8" tilecount="2" columns="2"><image source="Rungs.png"/></tileset>',
      ).toString("base64"),
    });
    const { id: packId, assets } = imported.project.artworkImports[0];
    // The replacement sheet changes only the first tile.
    const tileId = assets[0].id;
    await until("import ready", (s) => s.tilePickerIDs.includes(tileId));
    gesture("dense-paint-" + tileId);
    await until("private imported tile", (s) => s.artworkDraft && s.undo);
    await withMCP(cli, folder, ["-mcp"], async (writer) => {
      const args = { path, packId, baseRevision: imported.revision };
      if (entry === "editor") await writer("delete_artwork_import", args);
      else {
        const update = { ...args, png: replacementSheet };
        const { reviewToken } = await writer("preview_tileset_update", update);
        await writer("preview_tileset_update", { ...update, reviewToken });
      }
    });
    const external = await digest();
    assert.notEqual(external, imported.revision);
    const next = await tool("preview_blockout", {
      ...target,
      baseRevision: external,
      edits: [{ ...edits[0], kind: "blocked" }],
    });
    await until("review after external catalog change", (s) =>
      s.lastSeen?.includes(next.proposalId),
    );
    gesture("accept-review");
    await until("editor rejects uncertain tile", (s) => s.reviewAlert?.includes("artwork tile"));
    const request = { path, proposalId: next.proposalId };
    await assert.rejects(
      tool("review_proposal", { ...request, decision: "accept" }),
      /artwork tile/,
    );
    assert.equal(await digest(), external);
    await tool("review_proposal", { ...request, decision: "dismiss" });
    await until("retained imported draft", (s) => !s.reviewId && s.artworkDraft && s.undo);
    gesture("undo");
    await until("undo imported tile", (s) => !s.draft);
    assert.equal(await digest(), external);
    console.log(
      "Guarded private Artwork",
      entry === "editor" ? "deletion" : "replacement",
      external,
    );
  }
}
