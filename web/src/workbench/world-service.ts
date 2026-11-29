import { decode, Workspace, type Entrance, type Exit, type Point } from "../model.js";

export async function loadWorld() {
  const response = await fetch("./api/project", { cache: "no-store" });
  if (response.status === 204 || response.status === 404) return;
  if (!response.ok) throw Error((await response.text()).trim());
  return new Workspace(decode(await response.json()));
}

export type WorldEdit =
  | { action: "create"; name: string; width: number; height: number }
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
      !next.project.scenes
        .slice(w.snapshot.project.scenes.length)
        .some((s) => s.id === result.sceneId)
    )
      throw Error("Could not identify the saved scene. Reopen this project.");
    w.acceptSceneAdditions(next);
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
