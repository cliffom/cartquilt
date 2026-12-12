import type { Workspace, Point } from "./model.js";
import { offsetSprites, sameActors, spritesFit } from "./sprite-editing.js";

export type ActorSelection = {
  projectId: string;
  revision: string;
  sceneId: string;
  mode: "sprites";
  layer: "actors";
  generation: string;
  actorIds: string[];
  units: "px";
  bounds: { x: number; y: number; width: number; height: number };
  actorDraft: boolean;
  sceneDraft: boolean;
};
export type ActorMove = {
  generation: string;
  baseRevision: string;
  sceneId: string;
} & ({ action: "preview"; offset: Point } | { action: "stage" | "dismiss"; reviewId: string });

export function actorShareBlocker(workspace: Workspace) {
  const id = workspace.selected;
  if (!id || workspace.desk !== "scene" || workspace.sceneMode(id) !== "sprites")
    return "Open Sprites to share actors.";
  const doc = workspace.documentFor(id);
  // A conflicting refresh can retain an older sprite baseline. Moving a draft
  // back to that baseline clears its dirty flag without recovering the saved IDs.
  const room = workspace.snapshot.project.scenes.find((scene) => scene.id === id);
  if (!room || !sameActors(room.actors, doc.baseline.actors))
    return "Sprites changed on disk. Review the saved version before sharing.";
  const ids = workspace.actorSelections.get(id);
  const saved = new Set(doc.baseline.actors.map((actor) => actor.id));
  if (
    !ids?.length ||
    new Set(ids).size !== ids.length ||
    ids.some((actorId) => !saved.has(actorId))
  )
    return "Save new actors or select saved actors before sharing.";
  if (doc.hasActorChanges || doc.actorPositionInput)
    return "Finish or save sprite edits before sharing.";
}

// A share is a reference to a particular selection, never a copy of the working scene.
// A fresh nonce on each explicit share also distinguishes separately opened projects.
export class ActorHandoff {
  private selection?: ActorSelection;
  review?: { id: string; offset: Point };

  clear() {
    this.selection = undefined;
    this.review = undefined;
  }

  share(workspace: Workspace) {
    const reason = actorShareBlocker(workspace);
    if (reason) throw Error(reason);
    const { project, revision } = workspace.snapshot;
    const sceneId = workspace.selected;
    const actorIds = sceneId && workspace.actorSelections.get(sceneId)?.slice();
    if (!sceneId || !actorIds) throw Error("Select actors to share.");
    const doc = workspace.documentFor(sceneId);
    const chosen = new Set(actorIds);
    let x = Infinity,
      y = Infinity,
      right = 0,
      bottom = 0;
    for (const a of doc.baseline.actors) {
      if (!chosen.has(a.id)) continue;
      x = Math.min(x, a.x);
      y = Math.min(y, a.y);
      right = Math.max(right, a.x + a.width);
      bottom = Math.max(bottom, a.y + a.height);
    }
    this.review = undefined;
    this.selection = {
      projectId: project.id,
      revision,
      sceneId,
      mode: "sprites",
      layer: "actors",
      generation: crypto.randomUUID(),
      actorIds,
      units: "px",
      bounds: { x, y, width: right - x, height: bottom - y },
      actorDraft: false,
      sceneDraft: doc.hasUnresolvedEdits,
    };
  }

  current(workspace: Workspace) {
    const s = this.selection;
    if (
      !s ||
      workspace.selected !== s.sceneId ||
      workspace.snapshot.project.id !== s.projectId ||
      workspace.snapshot.revision !== s.revision ||
      actorShareBlocker(workspace)
    )
      return;
    const ids = workspace.actorSelections.get(s.sceneId);
    if (ids?.length !== s.actorIds.length || ids.some((id, index) => id !== s.actorIds[index]))
      return;
    return { ...s, sceneDraft: workspace.documentFor(s.sceneId).hasUnresolvedEdits };
  }

  reconcile(workspace: Workspace) {
    if (this.selection && !this.current(workspace)) this.clear();
  }

  run(workspace: Workspace, move: ActorMove) {
    const selection = this.current(workspace);
    if (
      !selection ||
      move.generation !== selection.generation ||
      move.sceneId !== selection.sceneId ||
      move.baseRevision !== selection.revision
    )
      throw Error("The shared selection changed. Share the actors again.");
    if (move.action !== "preview" && (!this.review || move.reviewId !== this.review.id))
      throw Error("The actor move changed. Review the current suggestion.");
    if (move.action === "dismiss") {
      this.review = undefined;
      return;
    }
    if (move.action === "preview" && this.review)
      throw Error("Dismiss the current actor move first.");
    const offset = move.action === "preview" ? move.offset : this.review?.offset;
    if (
      !offset ||
      !Number.isSafeInteger(offset.x) ||
      !Number.isSafeInteger(offset.y) ||
      (!offset.x && !offset.y)
    )
      throw Error("Provide a nonzero whole-pixel move.");
    const doc = workspace.documentFor(selection.sceneId);
    const ids = new Set(selection.actorIds);
    const moved = offsetSprites(
      doc.scene.actors.filter((actor) => ids.has(actor.id)),
      offset,
    );
    if (moved.length !== ids.size || !spritesFit(moved, doc.scene))
      throw Error("Keep the full selection inside the scene.");
    if (move.action === "preview") {
      this.review = { id: crypto.randomUUID(), offset: { ...offset } };
      return;
    }
    if (move.action !== "stage") throw Error("Unknown actor move action.");
    const byId = new Map(moved.map((a) => [a.id, a]));
    doc.changeActorCanvas(doc.scene.actors.map((actor) => byId.get(actor.id) ?? actor));
    this.clear();
  }
}
