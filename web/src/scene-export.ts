import { editorWrite, inDesktop } from "./desktop.js";
import { projectPath } from "./editor-route.js";
export const sceneExportFormats = { tiled: "Tiled", gbdk: "GBDK blockout" };
export type SceneExportFormat = keyof typeof sceneExportFormats;

export async function downloadScene(sceneId: string, format: SceneExportFormat) {
  const path = projectPath(`api/project/scenes/${encodeURIComponent(sceneId)}/${format}`);
  if (inDesktop()) {
    const response = await editorWrite(`${path}/save`, { method: "POST" });
    if (!response.ok) throw Error((await response.text()).trim());
    return;
  }
  const response = await fetch(path);
  if (!response.ok) throw Error((await response.text()).trim());
  const url = URL.createObjectURL(await response.blob());
  const download = document.createElement("a");
  download.href = url;
  download.download = `${sceneId}-${format}.zip`;
  download.click();
  // Leave the URL available until the browser starts consuming the download.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
