import { decode, Workspace, type Entrance, type Exit, type Point } from "../model.js";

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

export async function saveSceneBlockout(w: Workspace, sceneId: string) {
  const { blockout } = w.documentFor(sceneId).scene;
  const response = await fetch(`./api/project/scenes/${encodeURIComponent(sceneId)}/blockout`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ baseRevision: w.snapshot.revision, blockout }),
  });
  if (response.headers.get("Cartquilt-Conflict") === "stale-revision") {
    // A retry can encounter the revision produced by its own lost response.
    const latest = await loadWorld();
    const saved = latest?.snapshot.project.scenes.find((scene) => scene.id === sceneId);
    if (latest && JSON.stringify(saved?.blockout) === JSON.stringify(blockout)) {
      try {
        w.acceptSceneAction(latest.snapshot, sceneId, "blockout");
        return;
      } catch {
        // Other project data changed as well. Keep the current draft.
      }
    }
    throw new RevisionConflict(
      "Another writer saved this project. Your blockout draft is still here.",
    );
  }
  if (!response.ok) throw Error((await response.text()).trim());
  w.acceptSceneAction(decode(await response.json()), sceneId, "blockout");
}
