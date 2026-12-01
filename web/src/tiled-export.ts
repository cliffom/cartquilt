import { projectPath } from "./editor-route.js";
export async function downloadTiledScene(sceneId: string) {
  const response = await fetch(
    projectPath(`api/project/scenes/${encodeURIComponent(sceneId)}/tiled`),
  );
  if (!response.ok) throw Error((await response.text()).trim());
  const url = URL.createObjectURL(await response.blob());
  const download = document.createElement("a");
  download.href = url;
  download.download = `${sceneId}-tiled.zip`;
  download.click();
  // Leave the URL available until the browser starts consuming the download.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
