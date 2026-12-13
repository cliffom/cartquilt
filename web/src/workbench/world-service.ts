import type { SceneType } from "../blockout-model.js";
import { editorWrite } from "../desktop.js";
import { projectPath } from "../editor-route.js";
import { sameActor, sameActors } from "../sprite-editing.js";
import {
  decodeArtworkAssets,
  decodeActorBatchUndo,
  type ActorGeometryEdit,
  type ActorHistoryEdit,
} from "../artwork-model.js";
import {
  decode,
  decodeBlockoutComparison,
  type SceneDocument,
  matchesSpritePlacement,
  sameSceneLayer,
  type Workspace,
  type Actor,
  type ActorReceipt,
  type Entrance,
  type Exit,
  type HistoryDirection,
  type Point,
  type Scene,
  type SceneLayer,
  type SceneLayers,
  type RoomSize,
  type LayerSubmission,
  type Snapshot,
} from "../model.js";

export async function readProjectSnapshot(since?: string, signal?: AbortSignal) {
  const query = since ? `?${new URLSearchParams({ since })}` : "";
  const response = await fetch(projectPath(`api/project${query}`), { cache: "no-store", signal });
  if (response.status === 204 || response.status === 404) return;
  if (!response.ok) throw Error((await response.text()).trim());
  return decode(await response.json());
}

export type WorldEdit =
  | {
      action: "create";
      sceneType: SceneType;
      options?: import("../world-settings.js").SceneOptions;
      layers?: string[];
      sceneId: string;
      name: string;
      width: number;
      height: number;
      world?: Point;
    }
  | { action: "rename"; name: string }
  | { action: "position"; world: Point }
  | { action: "delete" }
  | { action: "entrance"; entrance: Entrance }
  | {
      action: "exit";
      exit: Exit;
      returnRoute?: { trigger: Point; entranceId: string; arrival: Point };
    }
  | { action: "remove-entrance"; entrance: Pick<Entrance, "id"> }
  | { action: "remove-exit"; exit: Pick<Exit, "id"> }
  | {
      action: "artwork";
      artwork:
        | { op: "move-actor"; actorId: string; position: Point }
        | Omit<ActorGeometryEdit, "expectedActor">;
    };

export class RevisionConflict extends Error {}
export class ActorHistoryConflict extends Error {}
export class RejectedWorldWrite extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function actorRequestRejected(error: unknown) {
  return (
    error instanceof RevisionConflict ||
    error instanceof ActorHistoryConflict ||
    error instanceof RejectedWorldWrite
  );
}

export type ArtworkImportSource =
  | { kind: "tiles" | "sprite" }
  | { kind: "gbc-atlas" | "tiled"; manifest: File };

export type ArtworkImportRequest = ArtworkImportSource & {
  id: string;
  png: File;
  retry: boolean;
};

export async function importSceneArtwork(w: Workspace, request: ArtworkImportRequest) {
  const { id, kind, png, retry } = request;
  function importedAssets(result: {
    project: { artworkImports?: { id: string; name: string; assets: unknown[] }[] };
  }) {
    const pack = result.project.artworkImports?.find((entry) => entry.id === id);
    if (!pack) return;
    const assets = decodeArtworkAssets(pack.assets);
    const wrongKind =
      (kind === "sprite" && (assets.length !== 1 || assets[0]?.kind !== "sprite")) ||
      ((kind === "tiles" || kind === "tiled") && assets.some((asset) => asset.kind !== "tile"));
    if (!assets.length || assets.length !== pack.assets.length || wrongKind) {
      throw Error("Could not confirm the imported assets.");
    }
    return assets.map((asset) => ({
      ...asset,
      packId: pack.id,
      packName: pack.name,
      updatable: kind === "tiles" || kind === "tiled",
    }));
  }

  async function checkImport() {
    try {
      const response = await fetch(projectPath("api/project"), { cache: "no-store" });
      if (!response.ok) throw Error();
      const result = await response.json();
      const next = decode(result);
      if (next.project.id !== w.snapshot.project.id) throw Error();
      return { snapshot: next, assets: importedAssets(result) };
    } catch {
      throw Error("Could not check whether the import was saved. Try again to check its status.");
    }
  }

  let baseRevision = w.snapshot.revision;
  if (retry) {
    const { snapshot, assets } = await checkImport();
    if (assets) {
      w.refreshSceneSnapshot(snapshot);
      return assets;
    }
    baseRevision = snapshot.revision;
  }

  const data = new FormData();
  data.set("baseRevision", baseRevision);
  data.set("importId", id);
  data.set("kind", kind);
  data.set("png", png);
  if (request.kind === "gbc-atlas" || request.kind === "tiled")
    data.set("manifest", request.manifest);
  try {
    const response = await editorWrite(projectPath("api/artwork-assets/import"), {
      method: "POST",
      body: data,
    });
    if (!response.ok) {
      if (response.headers.get("Cartquilt-Conflict") === "stale-revision") {
        throw new RevisionConflict(
          "The project changed on disk. Try Import again to use the latest revision.",
        );
      }
      const message = (await response.text()).trim();
      if (response.status < 500) throw new RejectedWorldWrite(message, response.status);
      throw Error(message);
    }
    const result = await response.json();
    const next = decode(result);
    const assets = importedAssets(result);
    if (!assets) throw Error("Could not confirm the imported assets.");
    if (baseRevision === w.snapshot.revision) w.acceptArtworkImport(next);
    else w.refreshSceneSnapshot(next);
    return assets;
  } catch (error) {
    if (error instanceof RejectedWorldWrite) throw error;
    const { snapshot, assets } = await checkImport();
    if (!assets) throw error;
    w.refreshSceneSnapshot(snapshot);
    return assets;
  }
}

export async function deleteSceneArtwork(w: Workspace, packId: string, revision: string) {
  if (w.dirtySceneIds.size) throw Error("Save or discard scene drafts before deleting imports.");
  const endpoint = projectPath(
    `api/artwork-imports/${encodeURIComponent(packId)}?revision=${revision}`,
  );
  let response: Response;
  try {
    response = await editorWrite(endpoint, { method: "DELETE" });
  } catch {
    const latest = await readProjectSnapshot();
    if (!latest || latest.project.id !== w.snapshot.project.id)
      throw Error("Could not check whether the import was deleted.");
    w.refreshSceneSnapshot(latest);
    if (!latest.artworkImportIDs?.has(packId)) return;
    throw Error("Could not delete the import. Review its current usage and try again.");
  }
  if (response.ok && revision === w.snapshot.revision) {
    w.refreshSceneSnapshot(decode(await response.json()));
    return;
  }
  const latest = await readProjectSnapshot();
  if (latest) w.refreshSceneSnapshot(latest);
  if (response.ok) return;
  if (response.headers.get("Cartquilt-Conflict") === "stale-revision")
    throw Error("The project changed. Review the current usage before trying again.");
  if (response.status === 409 && response.headers.get("Content-Type") === "application/json")
    throw Error("Remove the placements that use this import before deleting it.");
  throw Error((await response.text()).trim());
}

type TilesetPixels = {
  source: string;
  tileSheet?: import("../artwork-model.js").ArtworkSheet;
  tileSheetPreview?: string;
  tiledTransparentColor?: string;
};

export type TilesetReview = TilesetPixels & {
  revision: string;
  packId: string;
  packName: string;
  sourceOnly?: boolean;
  changes: { tileId: string; cell: Point; scenes: { id: string; name: string }[] }[];
};

async function requestTilesetUpdate(
  packId: string,
  revision: string,
  png: File,
  apply: boolean,
  manifest?: File,
) {
  const query = new URLSearchParams({ revision, apply: String(apply) });
  let body: File | FormData = png;
  if (manifest) {
    body = new FormData();
    body.set("png", png);
    body.set("manifest", manifest);
  }
  const response = await editorWrite(
    projectPath(`api/artwork-assets/${encodeURIComponent(packId)}/update?${query}`),
    { method: "POST", body },
  );
  if (!response.ok) throw new RejectedWorldWrite((await response.text()).trim(), response.status);
  return response.json();
}

export async function reviewTilesetUpdate(
  packId: string,
  revision: string,
  png: File,
  manifest?: File,
) {
  const review: TilesetReview = await requestTilesetUpdate(packId, revision, png, false, manifest);
  return review;
}

export async function applyTilesetUpdate(
  w: Workspace,
  review: TilesetReview,
  png: File,
  manifest?: File,
) {
  try {
    const next = decode(
      await requestTilesetUpdate(review.packId, review.revision, png, true, manifest),
    );
    w.acceptArtworkImport(next);
  } catch (error) {
    if (error instanceof RejectedWorldWrite && error.status < 500) throw error;
    // A dropped response can leave a successfully committed replacement on disk.
    const response = await fetch(projectPath("api/project"), { cache: "no-store" });
    if (!response.ok) throw error;
    const saved = await response.json();
    if (
      !saved.project?.artworkImports?.some(
        (pack: TilesetPixels & { id: string }) =>
          pack.id === review.packId &&
          pack.source === review.source &&
          pack.tileSheetPreview === review.tileSheetPreview &&
          pack.tiledTransparentColor === review.tiledTransparentColor &&
          JSON.stringify(pack.tileSheet) === JSON.stringify(review.tileSheet),
      )
    )
      throw error;
    w.refreshSceneSnapshot(decode(saved));
  }
}

export async function reviewLatestScene(w: Workspace, sceneId: string) {
  const latest = await readProjectSnapshot();
  if (!latest) throw Error("The open project is unavailable.");
  const scene = w.compatibleSceneIn(latest, sceneId);
  w.refreshSceneSnapshot(latest);
  return scene;
}

async function writeWorldEdit(path: string, body: object, method = "POST") {
  const response = await editorWrite(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.headers.get("Cartquilt-Conflict") === "stale-revision")
    throw new RevisionConflict(
      "Another writer saved this project. Your entries are still here. Review the latest saved values before saving again.",
    );
  if (!response.ok) {
    const message = (await response.text()).trim();
    if (
      ["actor-removal-changed", "actor-batch-changed"].includes(
        response.headers.get("Cartquilt-Conflict") ?? "",
      )
    ) {
      throw new ActorHistoryConflict(message);
    }
    if (response.status < 500) throw new RejectedWorldWrite(message, response.status);
    throw Error(message);
  }
  return response.json();
}

export function actorRevertBlocker(w: Workspace, receipt: ActorReceipt) {
  if (receipt.blocked) return receipt.blocked;
  const doc = w.documents.get(receipt.sceneId);
  if (!doc) return "The original scene is unavailable.";
  if (
    doc.pendingActorBatch ||
    doc.unconfirmedActorWrites.length ||
    doc.actorPositionInput ||
    doc.actorFormDraft ||
    doc.stagedSprite ||
    receipt.effects.some(
      ({ id, after }) =>
        !sameActor(
          doc.scene.actors.find((a) => a.id === id),
          after,
        ) ||
        !sameActor(
          doc.baseline.actors.find((a) => a.id === id),
          after,
        ),
    ) ||
    [...w.detachedBlockouts.values()].some(
      (d) => d.scene.id === receipt.sceneId && d.draftTargets.includes("sprites"),
    )
  )
    return "Save or resolve the Sprites draft in this room first.";
}

export async function revertActorChange(w: Workspace, receipt: ActorReceipt, baseRevision: string) {
  const problem = actorRevertBlocker(w, receipt);
  if (problem) throw Error(problem);
  if (w.snapshot.revision !== baseRevision)
    throw new RevisionConflict("The project changed. Review the current receipt.");
  const { sceneId, id: receiptId } = receipt;
  const submit = () =>
    writeWorldEdit(projectPath("api/project/revert-actor-change"), {
      receiptId,
      sceneId,
      baseRevision,
    });
  const response = await submit().catch((err: unknown) => {
    if (actorRequestRejected(err)) throw err;
    return submit();
  });
  const next = decode(response);
  if (
    next.project.id !== w.snapshot.project.id ||
    !next.actorReceipts?.some(
      (r) => r.sceneId === sceneId && r.reverts === receiptId && r.baseRevision === baseRevision,
    )
  )
    throw Error("Could not confirm the reversal. Review the latest saved project.");
  return next;
}

export async function saveActorCanvas(w: Workspace, sceneId: string) {
  const doc = w.documentFor(sceneId);
  let write = doc.pendingActorBatch;
  if (!write) {
    const room = w.snapshot.project.scenes.find(({ id }) => id === sceneId);
    if (!room || !sameActors(room.actors, doc.baseline.actors))
      throw new RevisionConflict(
        "Sprites changed on disk. Undo the conflicting edits before saving.",
      );
    const changes = doc.actorCanvasChanges();
    if (!changes.length) return;
    write = {
      changes,
      actors: doc.scene.actors,
      baseRevision: w.snapshot.revision,
      id: `history-${crypto.randomUUID()}`,
    };
    doc.pendingActorBatch = write;
  }
  const { baseRevision, id: historyWriteId, actors, changes } = write;
  const path = projectPath(`api/project/scenes/${encodeURIComponent(sceneId)}/actions`);
  const submit = () =>
    writeWorldEdit(path, {
      action: "artwork",
      baseRevision,
      artwork: { op: "edit-actors", actorChanges: changes, historyWriteId },
    });
  try {
    const response = await submit().catch((error: unknown) => {
      if (actorRequestRejected(error)) throw error;
      return submit();
    });
    const next = decode(response);
    const inverse = decodeActorBatchUndo(response.actorBatchUndo);
    const room = w.compatibleSceneIn(next, sceneId);
    if (!room) {
      doc.pendingActorBatch = undefined;
      w.refreshSceneSnapshot(next);
      return "detached";
    }
    doc.acceptActorCanvasSave(actors, inverse);
    w.refreshSceneSnapshot(next);
  } catch (error) {
    if (actorRequestRejected(error)) doc.pendingActorBatch = undefined;
    if (error instanceof RevisionConflict) {
      const latest = await readProjectSnapshot();
      if (latest) {
        const room = w.compatibleSceneIn(latest, sceneId);
        w.refreshSceneSnapshot(latest);
        if (!room) return "detached";
        throw new RevisionConflict(
          sameActors(room.actors, doc.baseline.actors)
            ? "The latest changes are loaded. Save sprites again."
            : "Sprites changed on disk. Undo the conflicting edits before saving.",
        );
      }
    }
    throw error;
  }
}

export async function resizeScene(
  w: Workspace,
  id: string,
  size: RoomSize,
  direction?: HistoryDirection,
) {
  const doc = w.documentFor(id);
  if (doc.hasUnresolvedEdits || doc.dirty)
    throw Error("Save or undo this room’s drafts before resizing.");
  // A confirmed resize replaces the SceneDocument. Retain its request identity
  // until then so a manual retry can recover even if the first replay failed.
  doc.resizeWriteId ??= `resize-${crypto.randomUUID()}`;
  const body = {
    baseRevision: w.snapshot.revision,
    action: "resize",
    size,
    resizeWriteId: doc.resizeWriteId,
  };
  const path = projectPath(`api/project/scenes/${encodeURIComponent(id)}/actions`);
  const submit = async () => decode(await writeWorldEdit(path, body));
  let next: Snapshot;
  try {
    next = await submit();
  } catch (error) {
    if (error instanceof RevisionConflict || error instanceof RejectedWorldWrite) throw error;
    next = await submit();
  }
  const room = next.project.scenes.find((s) => s.id === id);
  if (room?.width !== size.width || room.height !== size.height)
    throw Error("Could not confirm the room dimensions.");
  w.refreshSceneSnapshot(next);
  w.documentFor(id).acceptResize(doc, size.anchor, direction);
}

export type ConnectionRequest = {
  baseRevision: string;
  sourceSceneId: string;
  destinationSceneId: string;
  trigger: Point & { width: number; height: number };
  arrival: Point;
  exitName: string;
  entranceName: string;
  exitFacing?: Exit["facing"];
  entranceFacing?: Entrance["facing"];
  velocity?: Exit["velocity"];
  returnRoute?: Extract<WorldEdit, { action: "exit" }>["returnRoute"];
};

export async function requestConnection(w: Workspace, input: ConnectionRequest, apply: boolean) {
  if (input.baseRevision !== w.snapshot.revision)
    throw new RevisionConflict("The reviewed revision changed. Review the latest rooms.");
  const dirty = w.dirtySceneIds;
  if (dirty.has(input.sourceSceneId) || dirty.has(input.destinationSceneId))
    throw new RejectedWorldWrite(
      "Save or resolve drafts in both rooms before connecting them.",
      409,
    );
  const path = projectPath(apply ? "api/project/connections" : "api/project/connections/preview");
  const result = await writeWorldEdit(path, input, apply ? "PUT" : "POST");
  const next = decode(result);
  if (
    next.project.id !== w.snapshot.project.id ||
    result.sceneId !== input.sourceSceneId ||
    (!apply && next.revision !== input.baseRevision)
  )
    throw Error("Unexpected connection response.");
  return next;
}

export function connectionCandidate(next: Snapshot, input: ConnectionRequest) {
  function route(sourceSceneId: string, destinationSceneId: string) {
    const source = next.project.scenes.find((s) => s.id === sourceSceneId);
    const target = next.project.scenes.find((s) => s.id === destinationSceneId);
    const exit = source?.exits.at(-1);
    const entrance = target?.entrances.find((e) => e.id === exit?.destination.entranceId);
    if (!exit || exit.destination.sceneId !== destinationSceneId || !entrance)
      throw Error("The connection preview is incomplete.");
    return { sourceSceneId, destinationSceneId, exit, entrance };
  }
  return {
    ...route(input.sourceSceneId, input.destinationSceneId),
    ...(input.returnRoute && { returnRoute: route(input.destinationSceneId, input.sourceSceneId) }),
  };
}

export async function saveWorldEdit(w: Workspace, sceneId: string | undefined, edit: WorldEdit) {
  const { action, ...fields } = edit;
  const create = action === "create";
  if (!create && !sceneId) throw Error("Select a scene first.");
  const result = await writeWorldEdit(
    create
      ? projectPath("api/project/scenes")
      : projectPath(`api/project/scenes/${encodeURIComponent(sceneId ?? "")}/actions`),
    {
      baseRevision: w.snapshot.revision,
      ...fields,
      ...(create ? {} : { action }),
    },
  );
  const next = decode(result);
  if (create) {
    if (
      result.sceneId !== edit.sceneId ||
      !next.project.scenes.some((s) => s.id === result.sceneId)
    )
      throw Error("Could not identify the saved scene. Reopen this project.");
    try {
      w.acceptSceneAdditions(next);
    } catch {
      // A replay can include another writer's changes alongside our saved scene.
      throw new RevisionConflict(
        "This scene was saved alongside other project changes. Choose Review latest to see the saved scene.",
      );
    }
    w.selected = result.sceneId;
  } else if (edit.action === "exit" && edit.returnRoute) {
    w.refreshSceneSnapshot(next);
  } else if (sceneId) {
    const kind =
      action === "entrance" ||
      action === "exit" ||
      action === "remove-entrance" ||
      action === "remove-exit"
        ? "connection"
        : action;
    const document = w.documentFor(sceneId);
    const actorId = edit.action === "artwork" ? edit.artwork.actorId : undefined;
    const previousActor = document.baseline.actors.find(({ id }) => id === actorId);
    w.acceptSceneAction(
      next,
      sceneId,
      kind,
      edit.action === "artwork" ? edit.artwork : undefined,
      true,
    );
    if (previousActor) {
      const savedActor = document.baseline.actors.find(({ id }) => id === actorId);
      if (savedActor) document.acceptInspectorActorEdit(previousActor, savedActor);
    }
    if (edit.action === "position") w.positions.set(sceneId, { ...document.scene.world });
  }
}

export async function saveActorGeometry(
  w: Workspace,
  sceneId: string,
  edit: ActorGeometryEdit,
  direction?: HistoryDirection,
): Promise<void> {
  const doc = w.documentFor(sceneId);
  if (direction) {
    await writeActorGeometry(w, sceneId, edit, direction);
    return;
  }

  const previous = doc.pendingActorGeometry.get(edit.actorId);
  if (previous) {
    const same =
      JSON.stringify(previous.position) === JSON.stringify(edit.position) &&
      JSON.stringify(previous.footprint) === JSON.stringify(edit.footprint);
    const canceled = await writeActorGeometry(w, sceneId, previous, undefined, !same);
    if (same && !canceled) return;
  }
  const actor = doc.baseline.actors.find(({ id }) => id === edit.actorId);
  if (!actor) throw new ActorHistoryConflict("The saved actor no longer exists.");
  if (
    actor.x === edit.position.x &&
    actor.y === edit.position.y &&
    JSON.stringify(actor.footprint ?? null) === JSON.stringify(edit.footprint)
  )
    return;
  await writeActorGeometry(w, sceneId, { ...edit, expectedActor: actor });
}

async function writeActorGeometry(
  w: Workspace,
  sceneId: string,
  edit: ActorGeometryEdit,
  direction?: HistoryDirection,
  cancelPrevious = false,
): Promise<boolean> {
  const { expectedActor, ...artwork } = edit;
  const doc = w.documentFor(sceneId);
  const initialSave = !direction || doc.pendingActorGeometry.get(edit.actorId) === edit;
  const branchedRedo = direction === "undo" && doc.isBranchedActorRedo(edit);
  const cancel = cancelPrevious || (direction === "undo" && (initialSave || branchedRedo));
  const pending = doc.pendingActorHistory.get(edit);
  const before = doc.baseline.actors.find(({ id }) => id === artwork.actorId);
  if (!pending && (!before || JSON.stringify(before) !== JSON.stringify(expectedActor))) {
    throw new ActorHistoryConflict("The saved actor changed. Its geometry was kept.");
  }
  const write =
    pending ??
    doc.beginActorHistoryWrite(
      edit,
      {
        baseRevision: w.snapshot.revision,
        id: `history-${crypto.randomUUID()}`,
        captureInverse: doc.captureArtworkInverse(artwork),
        acknowledgedGeometryWrites: [...doc.confirmedActorGeometryWrites],
      },
      initialSave,
    );
  if (initialSave) doc.pendingActorGeometry.set(edit.actorId, edit);
  const submission = {
    baseRevision: cancel ? w.snapshot.revision : write.baseRevision,
    ...(cancel ? { cancelPendingGeometry: true } : {}),
  };
  const rejectSubmission = doc.recordActorSubmission(write, {
    intent: direction ?? "save",
    ...submission,
  });
  let result: Record<string, unknown>;
  try {
    result = await writeWorldEdit(
      projectPath(`api/project/scenes/${encodeURIComponent(sceneId)}/actions`),
      {
        ...submission,
        action: "artwork",
        artwork: {
          ...artwork,
          historyWriteId: write.id,
          acknowledgedGeometryWrites: write.acknowledgedGeometryWrites,
        },
      },
    );
  } catch (err) {
    if (actorRequestRejected(err)) rejectSubmission();
    if (!cancel && (err instanceof RevisionConflict || err instanceof RejectedWorldWrite)) {
      if (initialSave) doc.finishPendingActorEdit(edit);
      else doc.pendingActorHistory.delete(edit);
    }
    throw err;
  }

  const next = decode(result);
  if (result.actorHistoryReplayed === true || result.actorHistoryCanceled === true) {
    const scene = w.compatibleSceneIn(next, sceneId);
    if (!scene) throw Error("This scene was removed or resized on disk.");
    const saved = scene.actors.find(({ id }) => id === artwork.actorId);
    w.refreshSceneSnapshot(next);
    if (result.actorHistoryCanceled === true) {
      if (initialSave) doc.finishPendingActorEdit(edit);
      else if (direction) doc.skipActorHistory(direction, edit);
      if (!direction && JSON.stringify(saved) !== JSON.stringify(before)) {
        throw new RevisionConflict(
          "Another writer changed this actor. Review the latest saved values before saving again.",
        );
      }
      return true;
    }
    const applied = {
      ...expectedActor,
      ...artwork.position,
      footprint: artwork.footprint ?? undefined,
    };
    if (JSON.stringify(saved) !== JSON.stringify(applied)) {
      if (!direction) doc.finishPendingActorEdit(edit);
      throw new ActorHistoryConflict(
        "The saved actor changed after the history write. Its geometry was kept.",
      );
    }
  } else {
    w.acceptSceneAction(next, sceneId, "artwork", artwork, true);
  }
  const saved = doc.baseline.actors.find(({ id }) => id === artwork.actorId);
  if (expectedActor && saved) doc.acceptInspectorActorEdit(expectedActor, saved);
  const inverse = write.captureInverse();
  if (inverse?.op !== "edit-actor") throw Error("Could not recover the previous actor geometry.");
  if (initialSave) doc.finishPendingActorEdit(edit, inverse);
  else if (branchedRedo) doc.replaceBranchedActorRedo(edit, inverse);
  else if (direction) {
    doc.pendingActorHistory.delete(edit);
    doc.acceptArtworkHistory(direction, inverse, write.order, edit);
  }
  for (const id of write.acknowledgedGeometryWrites ?? []) {
    doc.confirmedActorGeometryWrites.delete(id);
  }
  doc.confirmedActorGeometryWrites.add(write.id);
  if (cancel && direction === "undo") await writeActorGeometry(w, sceneId, inverse, direction);
  return false;
}

export async function removeSceneActor(w: Workspace, sceneId: string, actor: Actor) {
  const doc = w.documentFor(sceneId);
  const edit = doc.pendingActorRemovals.get(actor.id) ?? {
    op: "remove-actor" as const,
    actorId: actor.id,
    expectedActor: actor,
  };
  doc.pendingActorRemovals.set(actor.id, edit);
  let recovering = doc.pendingActorHistory.has(edit);
  for (let attempt = 0; ; attempt++) {
    try {
      const outcome = await saveSceneActorEdit(w, sceneId, edit);
      if (outcome === "removal-canceled") return removeSceneActor(w, sceneId, actor);
      return;
    } catch (err) {
      if (
        err instanceof RevisionConflict ||
        (err instanceof RejectedWorldWrite && (!recovering || err.status !== 409)) ||
        err instanceof ActorHistoryConflict ||
        !doc.pendingActorHistory.has(edit)
      ) {
        doc.finishPendingActorEdit(edit);
        throw err;
      }
      if (attempt > 0) throw err;
      recovering = true;
      // Replay the same removal receipt when Go may have committed before the response was lost.
    }
  }
}

export async function saveSceneActorEdit(
  w: Workspace,
  sceneId: string,
  edit: ActorHistoryEdit,
  direction?: HistoryDirection,
): Promise<"saved" | "placement-changed" | "removal-canceled"> {
  const doc = w.documentFor(sceneId);
  if (edit.op === "place-sprite") {
    const actorId = edit.actorId;
    edit = doc.pendingSpritePlacement((placement) => placement.actorId === actorId) ?? edit;
    const actor = doc.baseline.actors.find(({ id }) => id === actorId);
    if (actor && !doc.pendingActorHistory.has(edit)) {
      if (!matchesSpritePlacement(actor, edit)) return "placement-changed";
      doc.beginArtworkEdit()({ op: "remove-actor", actorId: actor.id, expectedActor: actor });
      return "saved";
    }
  }
  const pending = doc.pendingActorHistory.get(edit);
  const inspectorRemoval =
    edit.op === "remove-actor" && doc.pendingActorRemovals.get(edit.actorId) === edit;
  const branchedRedo = direction === "undo" && doc.isBranchedActorRedo(edit);
  const cancelRemoval =
    direction === "undo" && edit.op === "remove-actor" && (inspectorRemoval || branchedRedo);
  const cancelPlacement = direction === "undo" && edit.op === "place-sprite";
  const resolvePending = branchedRedo || cancelPlacement || cancelRemoval;
  const initialPlacement = edit.op === "place-sprite" && !pending;
  let actorIndex = pending?.actorIndex;
  if (!pending && edit.op === "remove-actor" && edit.expectedActor) {
    const actor = doc.baseline.actors.find(({ id }) => id === edit.actorId);
    if (JSON.stringify(actor) !== JSON.stringify(edit.expectedActor))
      throw new ActorHistoryConflict(
        "This actor changed since placement. Its saved record was kept.",
      );
  }
  if (!pending && edit.op === "restore-actor") {
    const actors = doc.baseline.actors;
    if (actors.some(({ id }) => id === edit.expectedActor?.id))
      throw new ActorHistoryConflict(
        "An actor with this ID already exists. Its saved record was kept.",
      );
    actorIndex = doc.actorRestoreIndex(edit);
    if (actorIndex === undefined)
      throw new ActorHistoryConflict(
        "The actor’s original position in the draw order is unavailable.",
      );
  }
  const path = projectPath(`api/project/scenes/${encodeURIComponent(sceneId)}`);
  const baseRevision = resolvePending
    ? w.snapshot.revision
    : (pending?.baseRevision ?? w.snapshot.revision);
  const submittedEdit =
    edit.op === "restore-actor" && actorIndex !== undefined ? { ...edit, actorIndex } : edit;
  const capture = pending?.captureInverse ?? doc.captureArtworkInverse(submittedEdit, true);
  const write =
    pending ??
    doc.beginActorHistoryWrite(
      edit,
      {
        baseRevision,
        id: `history-${crypto.randomUUID()}`,
        actorIndex,
        captureInverse: capture,
      },
      edit.op === "place-sprite" || inspectorRemoval,
    );
  const historyWriteId = write.id;
  const submission = {
    baseRevision,
    ...(submittedEdit.op === "restore-actor" && branchedRedo ? { cancelPendingRedo: true } : {}),
    ...(cancelPlacement ? { cancelPendingPlacement: true } : {}),
    ...(cancelRemoval ? { cancelPendingRemoval: true } : {}),
  };
  const rejectSubmission = doc.recordActorSubmission(write, {
    intent: direction ?? "save",
    ...submission,
  });
  let result: Record<string, unknown>;
  try {
    if (submittedEdit.op === "restore-actor") {
      const { expectedActor, neighbors, ...actor } = submittedEdit;
      result = await writeWorldEdit(
        `${path}/artwork`,
        {
          ...submission,
          actor: { ...actor, historyWriteId },
        },
        "PUT",
      );
    } else {
      const { expectedActor, ...actor } = submittedEdit;
      result = await writeWorldEdit(`${path}/actions`, {
        ...submission,
        action: "artwork",
        artwork: { ...actor, historyWriteId },
      });
    }
  } catch (err) {
    if (actorRequestRejected(err)) rejectSubmission();
    if (edit.op === "place-sprite") {
      const actorId = edit.actorId;
      const retryPlacement =
        !initialPlacement &&
        !resolvePending &&
        err instanceof RevisionConflict &&
        baseRevision !== w.snapshot.revision &&
        !doc.baseline.actors.some(({ id }) => id === actorId);
      const rejected =
        !resolvePending &&
        initialPlacement &&
        (err instanceof RevisionConflict || err instanceof RejectedWorldWrite);
      if (rejected || retryPlacement) doc.finishPendingActorEdit(edit);
      if (retryPlacement) return saveSceneActorEdit(w, sceneId, edit);
    } else if (!resolvePending && err instanceof RevisionConflict)
      doc.pendingActorHistory.delete(edit);
    throw err;
  }
  const next = decode(result);
  if (result.actorHistoryCanceled === true && (inspectorRemoval || cancelRemoval)) {
    const scene = w.compatibleSceneIn(next, sceneId);
    if (!scene) throw Error("This scene was removed or resized on disk.");
    w.refreshSceneSnapshot(next);
    if (edit.op === "remove-actor" && !scene.actors.some(({ id }) => id === edit.actorId)) {
      throw new ActorHistoryConflict("The actor is absent and its removal receipt is unavailable.");
    }
    if (inspectorRemoval) doc.finishPendingActorEdit(edit);
    else doc.skipActorHistory("undo", edit);
    return cancelRemoval ? "saved" : "removal-canceled";
  }
  if (edit.op === "remove-actor" && typeof result.removedActor !== "string") {
    throw Error("The service could not confirm the removed actor record.");
  }
  if (result.actorHistoryCanceled === true && edit.op !== "remove-actor") {
    const scene = w.compatibleSceneIn(next, sceneId);
    if (!scene) throw Error("This scene was removed or resized on disk.");
    w.refreshSceneSnapshot(next);
    const actorId = edit.op === "place-sprite" ? edit.actorId : edit.expectedActor?.id;
    if (scene.actors.some(({ id }) => id === actorId))
      throw new ActorHistoryConflict(
        "An actor with this ID is saved without a matching write receipt. Its saved record was kept.",
      );
    if (edit.op === "place-sprite") {
      doc.finishPendingActorEdit(edit);
      if (!cancelPlacement) return saveSceneActorEdit(w, sceneId, edit);
    } else {
      doc.skipActorHistory(direction ?? "redo", edit);
    }
    return "saved";
  }
  let recoveredActor: Actor | undefined;
  if (result.actorHistoryReplayed === true) {
    const scene = w.compatibleSceneIn(next, sceneId);
    if (!scene) throw Error("This scene was removed or resized on disk.");
    const actorId = edit.op === "restore-actor" ? edit.expectedActor?.id : edit.actorId;
    const savedActor = scene.actors.find(({ id }) => id === actorId);
    w.refreshSceneSnapshot(next);
    if (
      edit.op === "remove-actor"
        ? savedActor !== undefined
        : edit.op === "place-sprite"
          ? !matchesSpritePlacement(savedActor, edit)
          : !savedActor || JSON.stringify(savedActor) !== JSON.stringify(edit.expectedActor)
    )
      throw new ActorHistoryConflict(
        "The saved actor changed after the history write. Its saved record was kept.",
      );
    recoveredActor = savedActor;
    if (edit.op === "remove-actor" && w.objects.get(sceneId) === actorId) w.objects.delete(sceneId);
  } else {
    w.acceptSceneAction(next, sceneId, "artwork", submittedEdit);
  }
  if (edit.op === "place-sprite") {
    const actorId = edit.actorId;
    const actor = recoveredActor ?? doc.baseline.actors.find(({ id }) => id === actorId);
    if (!actor) throw Error("The service could not confirm the placed actor.");
    const inverse: ActorHistoryEdit = { op: "remove-actor", actorId, expectedActor: actor };
    doc.finishPendingActorEdit(edit, inverse);
    return cancelPlacement ? saveSceneActorEdit(w, sceneId, inverse, "undo") : "saved";
  }
  if (branchedRedo && edit.op === "restore-actor" && recoveredActor) {
    const inverse: ActorHistoryEdit = {
      op: "remove-actor",
      actorId: recoveredActor.id,
      expectedActor: recoveredActor,
    };
    if (doc.replaceBranchedActorRedo(edit, inverse))
      return saveSceneActorEdit(w, sceneId, inverse, "undo");
  }
  let inverse = recoveredActor
    ? { op: "remove-actor" as const, actorId: recoveredActor.id, expectedActor: recoveredActor }
    : capture(typeof result.removedActor === "string" ? result.removedActor : undefined);
  if (inverse?.op === "remove-actor") {
    const actorId = inverse.actorId;
    inverse = {
      ...inverse,
      expectedActor: doc.baseline.actors.find(({ id }) => id === actorId),
    };
  } else if (inverse?.op === "restore-actor" && edit.op === "remove-actor") {
    inverse = { ...inverse, expectedActor: edit.expectedActor, removalWriteId: historyWriteId };
  }
  if (inspectorRemoval || cancelRemoval) {
    if (inverse?.op !== "restore-actor") throw Error("Could not recover the removed actor record.");
    if (inspectorRemoval) doc.finishPendingActorEdit(edit, inverse);
    else if (!doc.replaceBranchedActorRedo(edit, inverse))
      throw Error("The removal history changed.");
    return cancelRemoval ? saveSceneActorEdit(w, sceneId, inverse, "undo") : "saved";
  }
  doc.pendingActorHistory.delete(edit);
  if (direction) doc.acceptArtworkHistory(direction, inverse, write.order, edit);
  else doc.beginArtworkEdit()(inverse);
  return "saved";
}

export type ResolutionSide = "saved" | "draft";
export type BlockoutReview = Extract<Awaited<ReturnType<typeof reviewBlockout>>, { input: object }>;
export async function reviewBlockout(projectId: string, doc: SceneDocument) {
  try {
    return await requestBlockoutReview(projectId, doc);
  } catch (err) {
    // The project can change between the snapshot GET and the comparison.
    if (!(err instanceof RevisionConflict)) throw err;
    return requestBlockoutReview(projectId, doc);
  }
}
async function requestBlockoutReview(projectId: string, doc: SceneDocument) {
  if (!doc.canResolveBlockout)
    throw Error("Confirm pending saves or undo moves before resolving terrain.");
  const { id, width, height, blockout: baseline } = doc.baseline;
  const structure = doc.blockoutStructure;
  const snapshot = await readProjectSnapshot();
  const saved = snapshot?.project.scenes.find((s) => s.id === id);
  if (
    !saved ||
    !snapshot ||
    snapshot.project.id !== projectId ||
    saved.width !== width ||
    saved.height !== height
  )
    throw Error("The project or room changed.");
  const working = doc.scene.blockout;
  let draft: Scene["blockout"];
  try {
    draft = doc.blockoutReviewDraft;
  } catch (error) {
    return { saved, problem: (error as Error).message };
  }
  const input = {
    projectId,
    width,
    height,
    ...structure,
    baseline,
    draft,
    baseRevision: snapshot.revision,
  };
  const path = projectPath(`api/project/scenes/${encodeURIComponent(id)}/blockout-resolution`);
  try {
    const diff = decodeBlockoutComparison(
      await writeWorldEdit(path, input),
      snapshot.revision,
      saved,
    );
    // A renewed comparison must never apply an ambiguous recovery as a
    // draft-only paint, even if a writer erased the tile during review.
    if (doc.interruptedResolution && diff.draftOnly)
      return {
        saved,
        problem: "An interrupted resolution would paint unconfirmed cells automatically.",
      };
    return { saved, input, working, path, ...diff };
  } catch (err) {
    // Even an unsupported third write can be inspected in the matched view.
    if (err instanceof RejectedWorldWrite) return { saved, problem: err.message };
    throw err;
  }
}

export async function resolveBlockout(
  w: Workspace,
  review: BlockoutReview,
  sides: ResolutionSide[],
) {
  const { input, path, saved, conflicts } = review;
  const doc = w.documentFor(saved.id);
  if (
    !doc.canResolveBlockout ||
    doc.scene.blockout !== review.working ||
    doc.baseline.blockout !== input.baseline ||
    input.projectId !== w.snapshot.project.id
  )
    throw Error("The draft changed. Close this comparison and review it again.");
  const choices = conflicts.map(({ x, y }, i) => ({ x, y, side: sides[i] }));
  doc.pendingLayers.blockout = {
    baseRevision: input.baseRevision,
    value: input.draft,
    resolution: { previous: saved.blockout, choices, draftOnly: review.draftOnly },
  };
  try {
    const next = decode(await writeWorldEdit(path, { ...input, choices }, "PUT"));
    const merged = w.compatibleSceneIn(next, saved.id);
    if (!merged || next.revision === input.baseRevision)
      throw Error("Could not confirm this resolution.");
    doc.pendingLayers.blockout = undefined;
    doc.acceptBlockoutResolution(saved, merged);
    w.refreshSceneSnapshot(next, saved.id, "blockout");
  } catch (error) {
    if (error instanceof RevisionConflict || error instanceof RejectedWorldWrite)
      doc.pendingLayers.blockout = undefined;
    throw error;
  }
}

export class SceneLayerConflict extends RevisionConflict {
  constructor(
    readonly saved: Scene,
    layer: SceneLayer | "both",
  ) {
    super(
      layer === "both"
        ? "Another writer changed Artwork or Terrain. Your combined move is still here."
        : `Another writer saved this ${layer === "blockout" ? "blockout" : "artwork"}. Your draft is still here.`,
    );
  }
}

// A lost resolution reply does not authorize a plain PUT of the original
// draft. Fence a delayed request with exactly the reviewed saved terrain,
// then compare any remaining edits against the newest saved side.
async function settleResolution(w: Workspace, sceneId: string) {
  const doc = w.documentFor(sceneId);
  const pending = doc.pendingLayers.blockout;
  if (!pending?.resolution) return;
  let fenced = false;
  let latest = await readProjectSnapshot();
  if (latest?.revision === pending.baseRevision && w.compatibleSceneIn(latest, sceneId)) {
    try {
      latest = decode(
        await writeWorldEdit(
          projectPath(`api/project/scenes/${encodeURIComponent(sceneId)}/blockout`),
          {
            baseRevision: pending.baseRevision,
            blockout: pending.resolution.previous,
            advanceRevision: true,
          },
          "PUT",
        ),
      );
      fenced = true;
    } catch (err) {
      if (!(err instanceof RevisionConflict)) throw err;
      latest = await readProjectSnapshot();
    }
  }
  if (!latest || latest.revision === pending.baseRevision)
    throw Error("Could not confirm this resolution. Save again to check.");
  const saved = w.compatibleSceneIn(latest, sceneId);
  if (!saved) {
    w.refreshSceneSnapshot(latest);
    return "detached";
  }
  const unchanged = sameSceneLayer(saved.blockout, pending.resolution.previous);
  const conflict = doc.layerDirty("blockout") || !unchanged;
  // Only our own successful write at the disputed revision proves that
  // the delayed resolution cannot have committed. Review the actual draft
  // normally in that case, including any independent paint or partial Undo.
  if (!conflict || (fenced && unchanged)) doc.pendingLayers.blockout = undefined;
  else doc.supersedeBlockoutSave();
  w.refreshSceneSnapshot(latest);
  if (conflict) throw new SceneLayerConflict(saved, doc.combinedMovePending ? "both" : "blockout");
}

export async function saveCombinedMove(w: Workspace, sceneId: string) {
  const doc = w.documentFor(sceneId);
  if (doc.pendingLayers.blockout?.resolution && (await settleResolution(w, sceneId)))
    return "detached";
  const desired = { blockout: doc.scene.blockout, tileLayers: doc.scene.tileLayers };
  const layers = ["blockout", "tileLayers"] as const;
  let next = w.snapshot;
  for (let attempt = 0; attempt < 3; attempt++) {
    const saved = w.compatibleSceneIn(next, sceneId);
    if (!saved) {
      w.refreshSceneSnapshot(next);
      return "detached";
    }
    if (doc.blockoutReviewRequired) throw new SceneLayerConflict(saved, "both");
    const pending = doc.pendingCombinedMove;
    const matches = (value: SceneLayers) =>
      layers.every((layer) => sameSceneLayer(saved[layer], value[layer]));
    const accepted = (pending && matches(pending.value)) || matches(desired);
    if (!accepted && !matches(doc.baseline)) {
      throw new SceneLayerConflict(saved, "both");
    }
    if (matches(desired) && pending?.baseRevision !== next.revision) {
      w.refreshSceneSnapshot(next, sceneId, "both");
      doc.pendingCombinedMove = undefined;
      doc.combinedMovePending = false;
      return "saved";
    }
    const submission = pending?.baseRevision === next.revision ? pending.value : desired;
    doc.pendingCombinedMove = { baseRevision: next.revision, value: submission };
    try {
      next = decode(
        await writeWorldEdit(
          projectPath(`api/project/scenes/${encodeURIComponent(sceneId)}/layers`),
          { baseRevision: next.revision, ...submission },
          "PUT",
        ),
      );
    } catch (err) {
      // A stale revision explicitly rejects this submission. Retain any earlier
      // uncertain write, just as for a validation rejection.
      if (err instanceof RejectedWorldWrite || err instanceof RevisionConflict)
        doc.pendingCombinedMove = pending;
      if (!(err instanceof RevisionConflict)) throw err;
      const latest = await readProjectSnapshot();
      if (!latest) throw Error("The open project is unavailable. Your move is still here.");
      next = latest;
    }
  }
  throw Error("Save again to confirm the combined move.");
}

export async function saveSceneLayer<K extends SceneLayer>(
  w: Workspace,
  sceneId: string,
  layer: K,
  settingsOnly = false,
) {
  const doc = w.documentFor(sceneId);
  if (
    layer === "blockout" &&
    doc.pendingLayers.blockout?.resolution &&
    (await settleResolution(w, sceneId))
  )
    return "detached";
  function desired(): Scene[SceneLayer] {
    return settingsOnly
      ? { ...doc.baseline.blockout, profile: doc.scene.blockout.profile }
      : doc.scene[layer];
  }
  function reconcile(latest: Snapshot) {
    const saved = w.compatibleSceneIn(latest, sceneId);
    if (!saved) {
      w.refreshSceneSnapshot(latest);
      return false;
    }

    if (layer === "blockout" && doc.blockoutReviewRequired)
      throw new SceneLayerConflict(saved, layer);
    const value = saved[layer];
    const pending = doc.pendingLayers[layer];
    const matchesSubmission =
      pending &&
      (sameSceneLayer(value, pending.value) ||
        pending.earlierValues?.some((earlier) => sameSceneLayer(value, earlier)));
    if (
      !sameSceneLayer(value, doc.baseline[layer]) &&
      !sameSceneLayer(value, desired()) &&
      !matchesSubmission
    ) {
      if (layer === "blockout" && pending && pending.baseRevision !== latest.revision) {
        doc.supersedeBlockoutSave();
        w.refreshSceneSnapshot(latest);
      }
      throw new SceneLayerConflict(saved, layer);
    }
    if (latest.revision !== w.snapshot.revision || !sameSceneLayer(value, doc.baseline[layer])) {
      w.refreshSceneSnapshot(latest, sceneId, layer);
    }
    return true;
  }

  async function latestSnapshot() {
    const latest = await readProjectSnapshot();
    if (!latest) throw Error("The open project is unavailable. Your draft is still here.");
    return latest;
  }

  function submit({ baseRevision, value }: LayerSubmission) {
    return editorWrite(
      projectPath(
        `api/project/scenes/${encodeURIComponent(sceneId)}/${layer === "blockout" ? "blockout" : "artwork"}`,
      ),
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseRevision,
          [layer === "blockout" ? "blockout" : "layers"]: value,
          advanceRevision: true,
        }),
      },
    );
  }

  let latest = doc.pendingLayers[layer] ? await latestSnapshot() : w.snapshot;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!reconcile(latest)) return "detached";
    const pending = doc.pendingLayers[layer];
    // A GET at the original revision cannot tell whether the earlier PUT is still on its way.
    // Replay that submission at the same revision before saving a newer draft or undo.
    const replay = pending?.baseRevision === latest.revision ? pending : undefined;
    const needsFence = pending && !sameSceneLayer(pending.value, desired());
    if (!replay && sameSceneLayer(doc.baseline[layer], desired()) && !needsFence) {
      doc.pendingLayers[layer] = undefined;
      return "saved";
    }
    let submission: LayerSubmission = replay ?? {
      baseRevision: latest.revision,
      value: desired(),
    };
    doc.pendingLayers[layer] = submission;
    let response = await submit(submission);
    if (layer === "tileLayers" && replay && needsFence && response.status === 400) {
      // The tile may have disappeared since the original PUT. Save the corrected draft
      // at the same revision so either write can win, but both cannot commit.
      const value = desired();
      submission = {
        baseRevision: replay.baseRevision,
        value,
        earlierValues: [
          ...(replay.earlierValues ?? []).filter((earlier) => !sameSceneLayer(earlier, value)),
          replay.value,
        ],
      };
      // If the outcome is unknown, reconciliation needs to recognize either payload.
      doc.pendingLayers[layer] = submission;
      response = await submit(submission);
    }
    if (response.headers.get("Cartquilt-Conflict") === "stale-revision") {
      doc.pendingLayers[layer] = pending;
      latest = await latestSnapshot();
      continue;
    }
    if (!response.ok) {
      if (response.status < 500) doc.pendingLayers[layer] = pending;
      throw Error((await response.text()).trim());
    }

    const next = decode(await response.json());
    const stored = w.compatibleSceneIn(next, sceneId);
    if (
      !stored ||
      !sameSceneLayer(stored[layer], submission.value) ||
      next.revision === submission.baseRevision
    ) {
      throw Error(
        "The service could not confirm the save. Save again to check the stored revision.",
      );
    }
    w.refreshSceneSnapshot(next, sceneId, layer);
    doc.pendingLayers[layer] = undefined;
    if (sameSceneLayer(doc.baseline[layer], desired())) return "saved";
    latest = next;
  }
  throw Error("The project changed again. Save again to retry.");
}

export async function saveWorldSettings(
  w: Workspace,
  baseRevision: string,
  settings: import("../world-settings.js").WorldSettings | undefined,
  sceneId?: string,
  options?: import("../world-settings.js").SceneOptions,
) {
  const next = decode(
    await writeWorldEdit(
      projectPath("api/project/settings"),
      { baseRevision, settings, sceneId, options },
      "PUT",
    ),
  );
  w.acceptSettings(next, sceneId);
}
