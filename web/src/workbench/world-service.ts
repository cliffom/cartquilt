import { sameBlockout } from "../blockout-model.js";
import {
  decode,
  Workspace,
  type Entrance,
  type Exit,
  type Point,
  type Scene,
  type Snapshot,
} from "../model.js";

export async function loadWorld() {
  const response = await fetch("./api/project", { cache: "no-store" });
  if (response.status === 204 || response.status === 404) return;
  if (!response.ok) throw Error((await response.text()).trim());
  return new Workspace(decode(await response.json()));
}

export type WorldEdit =
  | { action: "create"; sceneId: string; name: string; width: number; height: number }
  | { action: "rename"; name: string }
  | { action: "position"; world: Point }
  | { action: "entrance"; entrance: Entrance }
  | { action: "exit"; exit: Exit }
  | { action: "artwork"; artwork: { op: "move-actor"; actorId: string; position: Point } };

export class RevisionConflict extends Error {}

export async function saveWorldEdit(w: Workspace, sceneId: string | undefined, edit: WorldEdit) {
  const { action, ...fields } = edit;
  const create = action === "create";
  if (!create && !sceneId) throw Error("Select a scene first.");
  const response = await fetch(
    create
      ? "./api/project/scenes"
      : `./api/project/scenes/${encodeURIComponent(sceneId ?? "")}/actions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseRevision: w.snapshot.revision,
        ...fields,
        ...(create ? {} : { action }),
      }),
    },
  );
  if (response.headers.get("Cartquilt-Conflict") === "stale-revision")
    throw new RevisionConflict(
      "Another writer saved this project. Your entries are still here. Review the latest saved values before saving again.",
    );
  if (!response.ok) throw Error((await response.text()).trim());
  const result = await response.json();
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
  } else if (sceneId) {
    const kind = action === "entrance" || action === "exit" ? "connection" : action;
    w.acceptSceneAction(
      next,
      sceneId,
      kind,
      edit.action === "artwork" ? edit.artwork : undefined,
      true,
    );
    if (edit.action === "position")
      w.positions.set(sceneId, { ...w.documentFor(sceneId).scene.world });
  }
}

export class BlockoutConflict extends RevisionConflict {
  constructor(readonly saved: Scene) {
    super("Another writer saved this blockout. Your draft is still here.");
  }
}

export async function saveSceneBlockout(w: Workspace, sceneId: string) {
  const doc = w.documentFor(sceneId);
  function reconcile(latest: Snapshot) {
    const saved = w.blockoutSceneIn(latest, sceneId);
    const { blockout } = saved;
    if (
      !sameBlockout(blockout, doc.baseline.blockout) &&
      !sameBlockout(blockout, doc.scene.blockout) &&
      !(doc.unconfirmedBlockout && sameBlockout(blockout, doc.unconfirmedBlockout))
    ) {
      throw new BlockoutConflict(saved);
    }
    if (latest.revision !== w.snapshot.revision || !sameBlockout(blockout, doc.baseline.blockout)) {
      w.refreshBlockoutSnapshot(latest, sceneId);
    }
    doc.unconfirmedBlockout = undefined;
  }

  async function latestSnapshot() {
    const latest = await loadWorld();
    if (!latest) throw Error("The open project is unavailable. Your draft is still here.");
    return latest.snapshot;
  }

  // Resolve the previous request before interpreting a newer draft or undo against its baseline.
  reconcile(doc.unconfirmedBlockout ? await latestSnapshot() : w.snapshot);
  for (let attempt = 0; attempt < 2 && doc.blockoutDirty; attempt++) {
    const { blockout } = doc.scene;
    doc.unconfirmedBlockout = blockout;
    const response = await fetch(`./api/project/scenes/${encodeURIComponent(sceneId)}/blockout`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseRevision: w.snapshot.revision, blockout }),
    });
    if (response.headers.get("Cartquilt-Conflict") === "stale-revision") {
      doc.unconfirmedBlockout = undefined;
      reconcile(await latestSnapshot());
      continue;
    }
    if (!response.ok) {
      if (response.status < 500) doc.unconfirmedBlockout = undefined;
      throw Error((await response.text()).trim());
    }
    const next = decode(await response.json());
    if (!sameBlockout(w.blockoutSceneIn(next, sceneId).blockout, blockout)) {
      throw Error(
        "The service returned a different blockout. Save again to check the stored revision.",
      );
    }
    w.acceptSceneAction(next, sceneId, "blockout");
    doc.unconfirmedBlockout = undefined;
  }
  if (doc.blockoutDirty) throw Error("The project changed again. Save again to retry.");
}
