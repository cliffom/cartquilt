import {
  createDesktopProject,
  editorWrite,
  inDesktop,
  pickDesktopProject,
  pickDesktopFolder,
} from "./desktop.js";
import { decode } from "./model.js";
const recentProjectsKey = "cartquilt.recentProjects";
const recentProjectLimit = 8;
const projectOpeningKey = "cartquilt.projectOpening";
type RecentProject = { name: string; path: string };

export type ProjectFileCommand = { action: "new" | "open" } | { action: "recent"; path: string };

export type ProjectOpening = { name?: string; startedAt: number };

export function rememberProjectOpening(
  destination: { url: string; name: string },
  startedAt: number,
) {
  try {
    const url = new URL(destination.url, location.href);
    if (url.protocol === location.protocol && url.host === location.host)
      sessionStorage.setItem(
        projectOpeningKey,
        JSON.stringify({ url: url.href, name: destination.name, startedAt }),
      );
  } catch {
    // A restricted webview can still open the project and show a generic status.
  }
}

export function readProjectOpening(): ProjectOpening | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(projectOpeningKey) ?? "null");
    if (
      value?.url === location.href &&
      typeof value.name === "string" &&
      typeof value.startedAt === "number"
    )
      return { name: value.name, startedAt: value.startedAt };
  } catch {
    // Storage is optional for presentation.
  }
}

export function clearProjectOpening() {
  try {
    sessionStorage.removeItem(projectOpeningKey);
  } catch {
    // Storage is optional for presentation.
  }
}

export function listenForProjectCommands(run: (command: ProjectFileCommand) => void) {
  const listener = (event: Event) => {
    const command = (event as CustomEvent).detail;
    if (
      command?.action === "new" ||
      command?.action === "open" ||
      (command?.action === "recent" && typeof command.path === "string")
    )
      run(command);
  };
  window.addEventListener("cartquilt:file-project", listener);
  return () => window.removeEventListener("cartquilt:file-project", listener);
}

export function syncRecentProjectMenu() {
  if (!inDesktop()) return;
  void import("./desktop-bindings/cartquilt/cmd/cartquilt/desktop/projectdialogservice.js")
    .then(({ SetRecentProjects }) => SetRecentProjects(recentProjects()))
    .catch((err) => console.error("Could not update Open Recent", err));
}

export function recentProjects(): RecentProject[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(recentProjectsKey) ?? "[]");
    return Array.isArray(saved)
      ? saved
          .filter((entry) => typeof entry?.name === "string" && typeof entry?.path === "string")
          .slice(0, recentProjectLimit)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentProjects(projects: RecentProject[]): boolean {
  try {
    localStorage.setItem(recentProjectsKey, JSON.stringify(projects.slice(0, recentProjectLimit)));
    syncRecentProjectMenu();
    return true;
  } catch {
    return false;
  }
}

export async function accessProject(path: string, name?: string, signal?: AbortSignal) {
  const response = await editorWrite(name === undefined ? "/api/project-open" : "/api/projects", {
    signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(name === undefined ? { path } : { path, name }),
  });
  return openedProject(response);
}

export async function pickProjectFolder(signal: AbortSignal): Promise<string> {
  if (inDesktop()) return pickDesktopFolder(signal);
  const response = await editorWrite("/api/project-folder-picker", {
    signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw Error((await response.text()).trim());
  if (response.status === 204) return "";
  const { path }: { path: string } = await response.json();
  return path;
}

export async function launchDesktopProject(
  action: "open" | "new",
  signal: AbortSignal,
  opening: (name?: string) => void,
) {
  if (action === "open") {
    const path = await pickDesktopProject(signal);
    if (path && !signal.aborted) {
      opening();
      return accessProject(path, undefined, signal);
    }
    return;
  }
  const opened = await createDesktopProject(signal, opening);
  if (!opened || signal.aborted) return;
  return projectDestination(opened.url, opened.name, opened.path);
}

async function openedProject(response: Response) {
  if (!response.ok) throw Error((await response.text()).trim());
  const url = response.headers.get("Location");
  if (!url)
    throw Error("Cartquilt did not return a project URL. Choose Open project to try again.");
  const saved = await response.json();
  const { project } = decode(saved);
  return projectDestination(url, project.name, saved.path);
}

export function projectDestination(url: string, name: string, path: unknown) {
  if (typeof path === "string" && path) {
    const entry = { name, path };
    const recent = [entry, ...recentProjects().filter((item) => item.path !== entry.path)];
    saveRecentProjects(recent);
  }
  return { url, name };
}
