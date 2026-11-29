import { sameBlockout, type BlockoutSubmission } from "../blockout-model.js";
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
    if (!saved) {
      w.refreshBlockoutSnapshot(latest);
      return false;
    }

    const { blockout } = saved;
    const submitted = doc.unconfirmedBlockout?.blockout;
    if (
      !sameBlockout(blockout, doc.baseline.blockout) &&
      !sameBlockout(blockout, doc.scene.blockout) &&
      !(submitted && sameBlockout(blockout, submitted))
    ) {
      throw new BlockoutConflict(saved);
    }
    if (latest.revision !== w.snapshot.revision || !sameBlockout(blockout, doc.baseline.blockout)) {
      w.refreshBlockoutSnapshot(latest, sceneId);
    }
    return true;
  }

  async function latestSnapshot() {
    const latest = await loadWorld();
    if (!latest) throw Error("The open project is unavailable. Your draft is still here.");
    return latest.snapshot;
  }

  function submit(submission: BlockoutSubmission) {
    return fetch(`./api/project/scenes/${encodeURIComponent(sceneId)}/blockout`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...submission, advanceRevision: true }),
    });
  }

  let latest = doc.unconfirmedBlockout ? await latestSnapshot() : w.snapshot;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!reconcile(latest)) return "detached";
    const pending = doc.unconfirmedBlockout;
    // A GET at the original revision cannot tell whether the earlier PUT is still on its way.
    // Replay that submission at the same revision before saving a newer draft or undo.
    const replay = pending?.baseRevision === latest.revision ? pending : undefined;
    const needsFence = pending && !sameBlockout(pending.blockout, doc.scene.blockout);
    if (!replay && !doc.blockoutDirty && !needsFence) {
      doc.unconfirmedBlockout = undefined;
      return "saved";
    }
    const submission = replay ?? { baseRevision: latest.revision, blockout: doc.scene.blockout };
    doc.unconfirmedBlockout = submission;
    const response = await submit(submission);
    if (response.headers.get("Cartquilt-Conflict") === "stale-revision") {
      doc.unconfirmedBlockout = pending;
      latest = await latestSnapshot();
      continue;
    }
    if (!response.ok) {
      if (response.status < 500) doc.unconfirmedBlockout = pending;
      throw Error((await response.text()).trim());
    }

    const next = decode(await response.json());
    const stored = w.blockoutSceneIn(next, sceneId);
    if (
      !stored ||
      !sameBlockout(stored.blockout, submission.blockout) ||
      next.revision === submission.baseRevision
    ) {
      throw Error(
        "The service could not confirm the blockout save. Save again to check the stored revision.",
      );
    }
    w.refreshBlockoutSnapshot(next, sceneId);
    doc.unconfirmedBlockout = undefined;
    if (!doc.blockoutDirty) return "saved";
    latest = next;
  }
  throw Error("The project changed again. Save again to retry.");
}
