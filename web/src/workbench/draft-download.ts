import type { SceneDocument } from "../model.js";
import { editorWrite, inDesktop } from "../desktop.js";

export async function downloadDraft(projectId: string, doc: SceneDocument) {
  const { scene, pendingLayers } = doc;
  const { id, name, width, height, blockout } = scene;
  const data = {
    projectId,
    sceneId: id,
    name,
    width,
    height,
    blockout,
    tileLayers: scene.tileLayers,
    stagedSprite: doc.stagedSprite,
    actors: doc.hasActorCanvasChanges ? scene.actors : undefined,
    unconfirmedSpriteEdit: doc.pendingActorBatch,
    actorFormDraft: doc.actorFormDraft,
    unconfirmedActorWrites: doc.unconfirmedActorWrites,
    unconfirmedBlockout: pendingLayers.blockout?.value,
    unconfirmedResolution: pendingLayers.blockout?.resolution,
    interruptedResolution: doc.interruptedResolution,
    unconfirmedMove: doc.pendingCombinedMove,
    unconfirmedArtwork: pendingLayers.tileLayers?.value,
  };
  const filename = `${id}-${draftKind(doc)}-draft.json`;
  const json = JSON.stringify(data, null, 2);
  if (inDesktop()) {
    const response = await editorWrite(`/desktop/drafts/${encodeURIComponent(filename)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: json,
    });
    if (!response.ok) throw Error((await response.text()).trim());

    return;
  }
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export const draftKind = (doc: SceneDocument) =>
  doc.hasLayerChanges("tileLayers") || doc.hasActorChanges ? "scene" : "blockout";
