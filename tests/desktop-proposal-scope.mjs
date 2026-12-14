import assert from "node:assert/strict";
import { cp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { withMCP } from "./e2e/helpers/mcp.mjs";

export async function exerciseProposalScope({ cli, folder, tool, gesture, until }) {
  const cells = [
    { x: 2, y: 2 },
    { x: 189, y: 117 },
  ];
  for (const kind of ["Terrain", "Blockout", "Profile"]) {
    for (const entry of ["chat", "editor"]) {
      const path = join(folder, kind + "-" + entry);
      const live = (name, args = {}) => tool(name, { path, ...args });
      const created = await live("create_project", { name: kind + " " + entry });
      await until("opened disposable project", (s) => s.project === kind + " " + entry);
      const room = await live("create_scene", {
        baseRevision: created.revision,
        name: "Room",
        width: 192,
        height: 120,
      });
      const sceneId = room.sceneId;
      let baseRevision = room.revision;
      const edits = cells.map((point, i) => ({
        op: "paint",
        kind: i ? "blocked" : "water",
        area: { ...point, width: 1, height: 1 },
      }));
      let preview = "preview_blockout",
        apply = "apply_blockout",
        args = { edits },
        mutation = args;
      if (kind === "Terrain") {
        const pack = await live("import_artwork", {
          baseRevision,
          importId: "import-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          kind: "tiled",
          pngName: "roads.png",
          manifestName: "roads.tsx",
          png: (await readFile("tests/fixtures/tiled-terrain/roads.png")).toString("base64"),
          manifest: (await readFile("tests/fixtures/tiled-terrain/roads.tsx")).toString("base64"),
        });
        const layer = await live("edit_scene", {
          baseRevision: pack.revision,
          sceneId,
          action: "artwork",
          artwork: { op: "add-layer", name: "Base" },
        });
        const layerId = layer.project.scenes.find((s) => s.id === sceneId).tileLayers.at(-1).id;
        const terrain = {
          setId: pack.project.artworkImports[0].terrainSets[0].id,
          color: 1,
          cells,
        };
        const painted = await live("edit_scene", {
          baseRevision: layer.revision,
          sceneId,
          action: "artwork",
          artwork: { op: "paint-terrain", terrain, layerId },
        });
        baseRevision = painted.revision;
        args = { layerId, terrain: { ...terrain, color: 0 } };
        preview = "preview_terrain";
        apply = "edit_scene";
        mutation = { action: "artwork", artwork: { op: "paint-terrain", ...args } };
      }
      if (kind === "Profile") {
        const seeded = await live("apply_blockout", {
          baseRevision,
          sceneId,
          edits: [
            { op: "profile", profile: "top-down" },
            ...edits.map((edit) => ({ ...edit, kind: "one-way" })),
          ],
        });
        baseRevision = seeded.revision;
        args = { edits: [{ op: "profile", profile: "platformer" }] };
        mutation = args;
      }
      const reference = path + "-reference";
      await cp(path, reference, { recursive: true });
      const manifest = join(path, "cartquilt.json");
      const before = await readFile(manifest);
      const candidate = await live(preview, { sceneId, baseRevision, ...args });
      const decision = { proposalId: candidate.proposalId, decision: "accept" };
      await until(
        "near cell painted",
        (s) =>
          s.previewId === decision.proposalId &&
          (s.terrainPainted === decision.proposalId || s.blockoutPainted === decision.proposalId),
      );
      if (entry === "editor") await gesture("accept-review");
      await assert.rejects(live("review_proposal", decision), /desktop preview/);
      assert.deepEqual(await readFile(manifest), before);
      assert.equal((await live("inspect_scene", { sceneId })).revision, baseRevision);
      await gesture("inspect-next");
      await until("complete scope acknowledged", (s) => s.lastSeen?.includes(decision.proposalId));
      await gesture("save-shortcut");
      await gesture("compare-review");
      await until(
        "saved comparison after full review",
        (s) => s.reviewId === decision.proposalId && !s.previewId,
      );
      await assert.rejects(live("review_proposal", decision), /desktop preview/);
      assert.deepEqual(await readFile(manifest), before);
      await gesture("compare-review");
      await until(
        "eligible candidate after return",
        (s) =>
          s.terrainPainted === decision.proposalId || s.blockoutPainted === decision.proposalId,
      );
      if (entry === "editor") {
        await gesture("accept-review");
        await until("panel closed after editor approval", (s) => !s.reviewId);
      }
      const receipt = await live("review_proposal", decision);
      assert.deepEqual(await live("review_proposal", decision), receipt);
      await assert.rejects(live("review_proposal", { ...decision, decision: "dismiss" }));
      await withMCP(cli, folder, ["-mcp"], async (headless) => {
        await headless(apply, { path: reference, sceneId, baseRevision, ...mutation });
        assert.deepEqual(
          await readFile(manifest),
          await readFile(join(reference, "cartquilt.json")),
        );
        assert.equal(
          (await headless("inspect_scene", { path, sceneId })).revision,
          receipt.revision,
        );
      });
    }
  }
}
