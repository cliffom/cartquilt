import { editorWrite } from "./desktop.js";
import { decode } from "./model.js";
const recentProjectsKey = "cartquilt.recentProjects";
const recentProjectLimit = 8;
type RecentProject = { name: string; path: string };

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

export async function createDesktopStarter(signal: AbortSignal) {
  const response = await editorWrite("/desktop/starter", { method: "POST", signal });
  if (response.status === 204) return;
  return openedProject(response);
}

async function openedProject(response: Response) {
  if (!response.ok) throw Error((await response.text()).trim());
  const url = response.headers.get("Location");
  if (!url)
    throw Error("Cartquilt did not return a project URL. Choose Open project to try again.");
  const saved = await response.json();
  const { project } = decode(saved);
  if (typeof saved.path === "string" && saved.path) {
    const entry = { name: project.name, path: saved.path };
    const recent = [entry, ...recentProjects().filter((item) => item.path !== entry.path)];
    saveRecentProjects(recent);
  }
  return { url, name: project.name };
}
