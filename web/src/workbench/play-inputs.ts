import { supportsTraversal } from "../world-settings.js";
import type { Workspace } from "../model.js";
import { playtestScenes } from "../playtest.js";
import { sameActors } from "../sprite-editing.js";

// Play captures working scenes. A staged placement, inspector form or
// unresolved submission alone doesn't change the simulation input.
export function playsDraft(workspace: Workspace, sceneId: string) {
  const sceneFor = (id: string) => workspace.documentFor(id).scene;
  return playtestScenes(sceneFor(sceneId), sceneFor).some(({ id }) => {
    const doc = workspace.documentFor(id);
    // Logo previews render only artwork. Linked logos are included solely to
    // explain why traversal stops, so their artwork is never displayed.
    if (doc.scene.blockout.profile !== doc.baseline.blockout.profile) return true;
    if (!supportsTraversal(doc.scene)) return id === sceneId && doc.layerDirty("tileLayers");
    return doc.draftTargets.some((target) =>
      target === "sprites"
        ? !sameActors(doc.scene.actors, doc.baseline.actors)
        : doc.layerDirty(target),
    );
  });
}
