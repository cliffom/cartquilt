import { editorWrite, exportDesktopScene, exportDesktopWorld, inDesktop } from "./desktop.js";
import { projectPath } from "./editor-route.js";
export const sceneExportFormats = { tiled: "Tiled", gbdk: "GBDK blockout" };
export type SceneExportFormat = keyof typeof sceneExportFormats;

export async function downloadScene(sceneId: string, format: SceneExportFormat) {
  if (inDesktop()) return exportDesktopScene(sceneId, format);
  const path = projectPath(`api/project/scenes/${encodeURIComponent(sceneId)}/${format}`);
  const response = await fetch(path);
  return downloadArchive(response, `${sceneId}-${format}.zip`);
}

export async function downloadWorld(revision: string, sceneIds: string[]) {
  if (inDesktop()) return exportDesktopWorld(revision, sceneIds);
  const response = await editorWrite(projectPath("api/project/export/tiled"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ baseRevision: revision, sceneIds }),
  });
  return downloadArchive(response, "world-tiled.zip");
}

async function downloadArchive(response: Response, name: string) {
  if (!response.ok) throw Error((await response.text()).trim());
  const url = URL.createObjectURL(await response.blob());
  const download = document.createElement("a");
  download.href = url;
  download.download = name;
  download.click();
  // Leave the URL available until the browser starts consuming the download.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return true;
}
