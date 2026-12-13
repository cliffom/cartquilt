import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { release } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const paint = (kind, x, y, width = 1) => [{ op: "paint", kind, area: { x, y, width, height: 1 } }];

// One disposable manifest, one connected writer and one independent stdio writer.
// Only fixture labels, revisions, window state and workbench captures leave the temp dir.
export async function exerciseRecovery({ folder, tool, writer, gesture, until, native }) {
  const evidence = join(".local", "live-recovery");
  await mkdir(evidence, { recursive: true });
  const path = join(folder, "Brook recovery");
  const project = await tool("create_project", { path, name: "Brook recovery" });
  await until("recovery project", (s) => s.project === "Brook recovery");
  const { sceneId, revision } = await tool("create_scene", {
    path,
    name: "Brook",
    width: 20,
    height: 18,
    baseRevision: project.revision,
  });
  const target = { path, sceneId };
  const inspect = () => tool("inspect_scene", target);
  const bytes = () => readFile(project.path);
  const session = () => tool("desktop_session", {});
  const trace = {
    build: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    host: process.platform,
    arch: process.arch,
    os:
      process.platform === "darwin"
        ? execFileSync("sw_vers", ["-productVersion"], { encoding: "utf8" }).trim()
        : release(),
    systemWebKit:
      process.platform === "darwin"
        ? execFileSync(
            "plutil",
            [
              "-extract",
              "CFBundleVersion",
              "raw",
              "/System/Library/Frameworks/WebKit.framework/Resources/Info.plist",
            ],
            { encoding: "utf8" },
          ).trim()
        : undefined,
    testHost: "livereviewtest",
    steps: [],
  };
  const flushTrace = () =>
    writeFile(join(evidence, "trace.json"), JSON.stringify(trace, null, 2) + "\n");
  async function record(step, details = {}, capture = true) {
    const {
      webview,
      width,
      height,
      scale,
      webFocus,
      visible,
      activeMode,
      canvasFocused,
      sceneCamera,
      undoTarget,
      artworkDraft,
      reviewId,
      selectedActors,
    } = await until(step, (s) => s.project === "Brook recovery" && s.visible);
    const { image, ...window } = await native(capture ? "capture-workbench" : "native-state");
    assert.ok(window.visible && !window.minimised);
    if (capture) {
      const png = Buffer.from(image, "base64");
      assert.equal(png.toString("ascii", 1, 4), "PNG");
      await writeFile(join(evidence, step + ".png"), png);
    }
    const sha256 = digest(await bytes());
    const state = await inspect();
    assert.equal(sha256, state.revision);
    trace.webview = webview;
    trace.steps.push({
      step,
      window,
      webFocus,
      visible,
      width,
      height,
      scale,
      activeMode,
      canvasFocused,
      sceneCamera,
      undoTarget,
      artworkDraft,
      reviewId,
      selectedActors,
      sha256,
      ...details,
    });
    console.log("Live recovery", step, sha256, JSON.stringify(details));
    await flushTrace();
    return state;
  }
  const navigate = (mode) => tool("navigate_desktop", { ...target, action: "scene", mode });
  await navigate("blockout");
  await until("blank Brook", (s) => s.canvas && s.activeMode === "Blockout");
  await record("start", { revision }, false);
  gesture("artwork");
  await until("Artwork", (s) => s.activeMode === "Artwork");
  gesture("add-layer");
  await until("unrelated draft", (s) => s.artworkDraft && s.undo);
  gesture("blockout");
  await until("Blockout", (s) => s.activeMode === "Blockout");
  gesture("contest");
  await until("four local marks", (s) => s.lastKeys === "contest" && s.canSaveBlockout);
  const independent = await writer("apply_blockout", {
    ...target,
    baseRevision: revision,
    edits: paint("water", 4, 1, 5),
  });
  const contested = await bytes();
  gesture("save");
  await until("conflict notice", (s) => s.resolve);
  gesture("resolve");
  await until("four disputed cells", (s) => s.disputed === 4 && !s.resolutionReady);
  assert.deepEqual(await bytes(), contested);
  await record("conflict", { revision: independent.revision });
  gesture("choose-draft");
  await until("all choices made", (s) => s.resolutionReady);
  gesture("save-resolution");
  await until("retained artwork draft", (s) => !s.modal && !s.canSaveBlockout && s.artworkDraft);
  const resolved = await record("resolved");
  assert.deepEqual(resolved.scene.blockout.terrain, [
    { kind: "blocked", x: 4, y: 1, width: 4, height: 1 },
    { kind: "water", x: 8, y: 1, width: 1, height: 1 },
  ]);

  const proposal = (baseRevision, kind = "water") =>
    tool("preview_blockout", { ...target, baseRevision, edits: paint(kind, 2, 2) });
  const accept = ({ proposalId }) =>
    tool("review_proposal", { path, proposalId, decision: "accept" });
  const shown = ({ proposalId }) =>
    until(
      "painted and acknowledged proposal",
      (s) =>
        s.visible &&
        s.reviewId === proposalId &&
        s.reviewed === proposalId &&
        s.lastSeen?.endsWith("/" + proposalId + "/seen") &&
        s.decisionButtons,
    );
  const refusal = async (candidate, reason) => {
    const before = await bytes();
    await assert.rejects(accept(candidate), reason);
    assert.deepEqual(await bytes(), before);
  };
  async function minimise() {
    gesture("minimise");
    let hidden;
    for (let i = 0; i < 50; i++) {
      hidden = await native("native-state");
      if (hidden.minimised) break;
    }
    assert.equal(hidden.minimised, true);
    return hidden;
  }
  const hidden = await minimise();
  const retired = await proposal(resolved.revision, "blocked");
  await refusal(retired, /desktop preview/);
  const pending = await proposal(resolved.revision);
  assert.notEqual(pending.proposalId, retired.proposalId);
  await refusal(pending, /desktop preview/);
  assert.equal((await native("native-state")).minimised, true);
  trace.steps.push({
    step: "minimised",
    window: hidden,
    retired: retired.proposalId,
    pending: pending.proposalId,
    sha256: digest(await bytes()),
  });
  await flushTrace();
  gesture("foreground");
  const view = await shown(pending);
  assert.ok(view.artworkDraft);
  assert.match(view.reviewText, /Agent proposal · Replace Blockout · Brook/);
  assert.ok(view.reviewText.includes("(" + sceneId + ")"));
  assert.match(view.reviewText, /Save is for your edits only/);
  await refusal(retired, /proposal changed/);
  await refusal(pending, /unsaved changes/);
  await record("draft-blocked", { base: resolved.revision });
  const competing = await writer("apply_blockout", {
    ...target,
    baseRevision: resolved.revision,
    edits: paint("water", 12, 4),
  });
  await refusal(pending, /project changed on disk/);
  await until("stale review removed", (s) => !s.reviewId && s.artworkDraft);
  assert.deepEqual((await session()).dirtySceneIds, [sceneId]);
  await record("stale", { retired: pending.proposalId, revision: competing.revision });
  gesture("artwork");
  await until("retained layer", (s) => s.activeMode === "Artwork" && s.artworkDraft);
  gesture("dense-save");
  await until("human layer saved separately", (s) => !s.draft && s.saveState === "Saved");
  const baseline = await record("scoped-save");
  assert.deepEqual(baseline.scene.blockout, competing.project.scenes[0].blockout);
  assert.equal(baseline.scene.tileLayers.length, 1);
  gesture("blockout");
  const saved = await until("saved cell", (s) => s.activeMode === "Blockout" && s.terrain);
  const fresh = await proposal(baseline.revision);
  const candidate = await shown(fresh);
  assert.equal(candidate.canSaveBlockout, false);
  assert.deepEqual(candidate.terrain, saved.waterSample);
  assert.notDeepEqual(candidate.terrain, saved.terrain);
  assert.equal(fresh.revision, baseline.revision);
  assert.equal(fresh.sceneId, sceneId);
  assert.equal((await session()).proposalId, fresh.proposalId);
  const before = await bytes();
  // A new ID is always rejected before /seen, even on a visible host. Also
  // exercise the guard after a clean review has actually been acknowledged.
  const concealed = await minimise();
  await refusal(fresh, /desktop preview/);
  assert.equal((await native("native-state")).minimised, true);
  trace.steps.push({
    step: "minimised-after-display",
    window: concealed,
    proposalId: fresh.proposalId,
    base: baseline.revision,
    sha256: digest(await bytes()),
  });
  await flushTrace();
  gesture("foreground");
  await shown(fresh);
  gesture("save-shortcut");
  gesture("compare-review");
  await until(
    "saved comparison",
    (s) =>
      s.reviewId === fresh.proposalId && !s.previewId && s.terrain?.join() === saved.terrain.join(),
  );
  await refusal(fresh, /desktop preview/);
  assert.deepEqual(await bytes(), before);
  await record("compare", { base: baseline.revision });
  gesture("compare-review");
  await shown(fresh);
  await record("candidate", {
    base: baseline.revision,
    proposalId: fresh.proposalId,
    terrain: fresh.blockout.terrain,
  });
  gesture("accept-review");
  await until("accepted by editor", (s) => !s.reviewId && !s.previewId && !s.draft);
  const accepted = await inspect();
  assert.notEqual(accepted.revision, baseline.revision);
  assert.deepEqual(accepted.scene.blockout, fresh.blockout);
  const decision = {
    proposalId: fresh.proposalId,
    decision: "accept",
    revision: accepted.revision,
  };
  assert.deepEqual(await accept(fresh), decision);
  assert.deepEqual(await accept(fresh), decision);
  assert.deepEqual((await writer("open_project", { path })).project.scenes[0], accepted.scene);
  await record("accepted", decision);

  gesture("focus-canvas");
  const owner = await until(
    "Blockout canvas focus",
    (s) => s.canvasFocused && s.activeMode === "Blockout",
  );
  const discard = await proposal(accepted.revision, "blocked");
  await shown(discard);
  gesture("dismiss-review");
  const returned = await until("focus after dismissal", (s) => !s.reviewId && s.canvasFocused);
  assert.deepEqual(returned.sceneCamera, owner.sceneCamera);
  assert.equal(returned.activeMode, owner.activeMode);
  assert.equal(returned.undoTarget, owner.undoTarget);
  assert.equal((await session()).sceneId, sceneId);
  assert.equal(digest(await bytes()), accepted.revision);
  await record("dismissed", { dismissed: discard.proposalId });
  gesture("resume-edit");
  await until(
    "keyboard paint in restored canvas",
    (s) => s.lastKeys === "resume-edit" && s.draft && s.undo && s.canSaveBlockout,
  );
  gesture("undo");
  await until("undo only keyboard edit", (s) => !s.draft);
  gesture("dense-redo");
  await until("redo keyboard edit", (s) => s.draft && s.canSaveBlockout);
  gesture("save");
  await until("keyboard mark saved", (s) => !s.draft && s.saveState === "Saved");
  const keyboard = await record("keyboard");
  assert.notEqual(keyboard.revision, accepted.revision);
  assert.deepEqual(keyboard.scene.blockout.terrain, [
    ...accepted.scene.blockout.terrain,
    { kind: "blocked", x: 7, y: 2, width: 1, height: 1 },
  ]);
  const pair = [
    {
      id: "courier",
      name: "Courier",
      sprite: "starter:courier",
      x: 32,
      y: 8,
      width: 12,
      height: 16,
    },
    {
      id: "courier-east",
      name: "Courier",
      sprite: "starter:courier",
      x: 56,
      y: 8,
      width: 12,
      height: 16,
      footprint: { x: 1, y: 8, width: 8, height: 8 },
    },
  ];
  const batch = (baseRevision, actorChanges) =>
    tool("edit_scene", {
      ...target,
      baseRevision,
      action: "artwork",
      artwork: { op: "edit-actors", actorChanges },
    });
  const inserted = await batch(
    keyboard.revision,
    pair.map((actor) => ({ op: "insert", actorId: actor.id, actor })),
  );
  await navigate("sprites");
  await until("same-name Couriers", (s) => s.actorRows.length === 2);
  gesture("select-pair");
  await until(
    "keyboard marquee",
    (s) => s.lastKeys === "select-pair" && s.selectedActors.length === 2,
  );
  assert.equal((await session()).actorSelection, undefined);
  async function share() {
    gesture("share-actors");
    await until("explicit sharing", (s) => s.actorShared);
    const { actorSelection } = await session();
    assert.deepEqual(
      actorSelection.actorIds,
      pair.map((a) => a.id),
    );
    assert.deepEqual(actorSelection.bounds, { x: 32, y: 8, width: 36, height: 16 });
    assert.equal(actorSelection.revision, inserted.revision);
    const suggest = (action, args) =>
      tool("review_actor_move", {
        ...target,
        action,
        baseRevision: actorSelection.revision,
        generation: actorSelection.generation,
        ...args,
      });
    const { actorReviewId } = await suggest("preview", { offset: { x: 2, y: 1 } });
    assert.ok(actorReviewId);
    await until("visible suggestion", (s) => s.actorReview === actorReviewId);
    return () => suggest("stage", { reviewId: actorReviewId });
  }
  const revoked = await share();
  gesture("stop-sharing");
  await until("revoked selection", (s) => !s.actorShared && !s.actorReview);
  await assert.rejects(revoked(), /Show the actor suggestion in the inspector before staging/);
  assert.equal((await session()).actorSelection, undefined);
  assert.equal(digest(await bytes()), inserted.revision);
  const stage = await share();
  await record("shared");
  await stage();
  const draft = await until("local group draft", (s) => s.draft && s.undo && !s.actorShared);
  assert.ok(draft.actorRows[0].includes("(34, 9) px") && draft.actorRows[1].includes("(58, 9) px"));
  await record("staged");
  gesture("undo");
  const restored = await until("one local Undo", (s) => !s.draft);
  assert.ok(
    restored.actorRows[0].includes("(32, 8) px") && restored.actorRows[1].includes("(56, 8) px"),
  );
  assert.equal(digest(await bytes()), inserted.revision);
  const move = (actor, x) => ({ op: "move", actorId: actor.id, position: { x, y: actor.y } });
  const moved = await batch(
    inserted.revision,
    pair.map((a) => move(a, a.x + 8)),
  );
  const receipt = moved.actorReceipts[0];
  assert.equal(receipt.origin, "Live MCP");
  assert.equal(receipt.baseRevision, inserted.revision);
  assert.equal(receipt.revision, moved.revision);
  assert.deepEqual(
    receipt.effects.map((e) => e.actorId),
    pair.map((a) => a.id),
  );
  await until("committed group move", (s) => !s.draft && s.actorRows[0]?.includes("(40, 8) px"));
  await record("direct", { receiptId: receipt.id, base: inserted.revision });
  gesture("blockout");
  await until("Blockout after move", (s) => s.activeMode === "Blockout");
  gesture("paint-water");
  await until("intervening human edit", (s) => s.canSaveBlockout);
  gesture("save");
  await until("intervening save", (s) => !s.draft && s.saveState === "Saved");
  const intervening = await inspect();
  assert.notDeepEqual(intervening.scene.blockout, moved.project.scenes[0].blockout);
  gesture("artwork");
  await until("Artwork before reversal", (s) => s.activeMode === "Artwork");
  gesture("add-layer");
  const local = await until("local undo target", (s) => s.artworkDraft && !!s.undoTarget);
  gesture("inspect-actor-receipt");
  await until(
    "attributed receipt",
    (s) =>
      s.actorReceipt?.includes(receipt.id) &&
      s.actorReceipt.includes("Live MCP") &&
      s.actorReceipt.includes("Courier · courier-east"),
  );
  await record("receipt", { receiptId: receipt.id, base: intervening.revision });
  gesture("drop-reversal-reply");
  await until("armed lost reply", (s) => s.reversalRequests?.length === 0);
  gesture("revert-actor-change");
  const reversed = await until(
    "reversal retains draft",
    (s) => s.hasReversal && !s.modal && s.artworkDraft && s.undo,
  );
  assert.equal(reversed.undoTarget, local.undoTarget);
  const request = { baseRevision: intervening.revision, sceneId, receiptId: receipt.id };
  assert.deepEqual(reversed.reversalRequests, [request, request]);
  const inverse = await record("reversed", request);
  assert.notEqual(inverse.revision, intervening.revision);
  assert.deepEqual(inverse.scene, { ...intervening.scene, actors: pair });
  gesture("undo");
  await until("Undo addresses artwork", (s) => !s.artworkDraft && !s.draft);
  const replay = await tool("revert_actor_change", { path, ...request });
  assert.equal(replay.actorHistoryReplayed, true);
  assert.equal(replay.revision, inverse.revision);
  assert.equal(replay.actorReceipts.filter((e) => e.reverts === receipt.id).length, 1);
  assert.equal(replay.actorReceipts[0].origin, "Editor");
  assert.equal(replay.actorReceipts[0].baseRevision, intervening.revision);
  assert.equal(digest(await bytes()), inverse.revision);
  const next = await batch(inverse.revision, [move(pair[0], 37), move(pair[1], 61)]);
  assert.equal(next.actorReceipts[0].effects.length, 2);
  const conflicting = await batch(next.revision, [move(pair[0], 41)]);
  await assert.rejects(
    tool("revert_actor_change", {
      ...target,
      receiptId: next.actorReceipts[0].id,
      baseRevision: conflicting.revision,
    }),
    /sprite changed/,
  );
  assert.equal(digest(await bytes()), conflicting.revision);
  const expectedActors = [
    { ...pair[0], x: 41 },
    { ...pair[1], x: 61 },
  ];
  const refused = await record("conflicting", { refused: next.actorReceipts[0].id });
  assert.deepEqual(refused.scene.actors, expectedActors);
  gesture("blockout");
  await until("keyboard return", (s) => s.activeMode === "Blockout");
  gesture("paint");
  await until("final manual edit", (s) => s.canSaveBlockout && s.canvasFocused);
  gesture("save");
  await until("final save", (s) => !s.draft && s.saveState === "Saved");
  const final = await record("final");
  assert.notEqual(final.revision, conflicting.revision);
  const reopened = await writer("open_project", { path });
  assert.equal(reopened.revision, final.revision);
  assert.deepEqual(reopened.project.scenes[0], final.scene);
  assert.deepEqual(final.scene.actors, expectedActors);
  const archive = await tool("export_scene", {
    ...target,
    baseRevision: final.revision,
    format: "tiled",
  });
  assert.equal(archive.revision, final.revision);
  const files = unzipSync(Buffer.from(archive.zip, "base64"));
  const { layers } = JSON.parse(Buffer.from(files[sceneId + ".tmj"]).toString());
  const objects = (name) => layers.find((l) => l.name === name).objects;
  assert.deepEqual(
    objects("Actors").map((a) => [
      a.properties.find((p) => p.name === "cartquiltId").value,
      a.x,
      a.y,
    ]),
    final.scene.actors.map((a) => [a.id, a.x, a.y]),
  );
  assert.deepEqual(
    objects("Blockout").map((a) => [a.name, a.x, a.y, a.width, a.height]),
    final.scene.blockout.terrain.map((r) => [r.kind, r.x * 8, r.y * 8, r.width * 8, r.height * 8]),
  );
  assert.equal(digest(await bytes()), final.revision);
  await record(
    "reopened-export",
    {
      revision: archive.revision,
      tiledMap: sceneId + ".tmj",
      actors: final.scene.actors,
      terrain: final.scene.blockout.terrain,
    },
    false,
  );
}
