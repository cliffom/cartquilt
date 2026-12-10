import { projectRoot } from "./editor-route.js";
import type { SceneExportFormat } from "./scene-export.js";
import { ExportOutcome } from "./desktop-bindings/cartquilt/cmd/cartquilt/desktop/models.js";

export function inDesktop() {
  return (
    typeof location !== "undefined" &&
    (location.origin === "wails://localhost" || location.origin === "http://wails.localhost")
  );
}

// WKWebView omits Origin for same-origin writes on the private app scheme.
export function editorWrite(path: string, options: RequestInit) {
  if (!inDesktop()) return fetch(path, options);
  const headers = new Headers(options.headers);
  headers.set("X-Cartquilt-Desktop", "1");
  return fetch(path, { ...options, headers, mode: "same-origin" });
}

export async function exportDesktopScene(sceneID: string, format: SceneExportFormat) {
  const { ExportScene } = await import(
    "./desktop-bindings/cartquilt/cmd/cartquilt/desktop/sceneexportservice.js"
  );
  const slug = projectRoot(location.pathname).split("/")[2];
  if (!slug) throw Error("Open a project to export its scene.");
  const outcome = await ExportScene(slug, sceneID, format);
  return archiveWasSaved(outcome);
}

export async function exportDesktopWorld(revision: string, sceneIds: string[]) {
  const { ExportWorld } = await import(
    "./desktop-bindings/cartquilt/cmd/cartquilt/desktop/sceneexportservice.js"
  );
  const slug = projectRoot(location.pathname).split("/")[2];
  if (!slug) throw Error("Open a project to export its World.");
  return archiveWasSaved(await ExportWorld(slug, revision, sceneIds));
}

function archiveWasSaved(outcome: ExportOutcome) {
  switch (outcome) {
    case ExportOutcome.ExportSaved:
      return true;
    case ExportOutcome.ExportCancelled:
      return false;
    case ExportOutcome.$zero:
      throw Error("Native export returned an empty outcome.");
    default:
      throw Error(`Unexpected native export outcome: ${outcome satisfies never}`);
  }
}

export async function pickDesktopFolder(signal: AbortSignal) {
  const { PickFolder } = await import(
    "./desktop-bindings/cartquilt/cmd/cartquilt/desktop/projectdialogservice.js"
  );
  signal.throwIfAborted();
  return PickFolder().cancelOn(signal);
}

export async function pickDesktopProject(signal: AbortSignal) {
  const { PickProject } = await import(
    "./desktop-bindings/cartquilt/cmd/cartquilt/desktop/projectdialogservice.js"
  );
  signal.throwIfAborted();
  return PickProject().cancelOn(signal);
}

export async function createDesktopProject(signal: AbortSignal, progress: (name: string) => void) {
  const [{ NewProject }, { CartquiltProjectCreation }, { Events }] = await Promise.all([
    import("./desktop-bindings/cartquilt/cmd/cartquilt/desktop/projectdialogservice.js"),
    import("./desktop-bindings/events/index.js"),
    import("/wails/runtime.js"),
  ]);
  signal.throwIfAborted();
  const unsubscribe = Events.On(CartquiltProjectCreation, ({ data }) => {
    if (!signal.aborted) progress(data);
  });
  try {
    return await NewProject().cancelOn(signal);
  } finally {
    unsubscribe();
  }
}
