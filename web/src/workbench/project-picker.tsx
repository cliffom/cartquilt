import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { accessProject, recentProjects, saveRecentProjects } from "../project-access.js";

function projectPath(folder: string, name: string) {
  const basename = name
    .trim()
    .replace(/[<>:"/\\|?*]/g, "-")
    .replace(/[. ]+$/, "");
  return `${folder.replace(/\/$/, "")}/${basename || "New Project"}`;
}

export function ProjectPicker({ error: loadError }: { error: string }) {
  const [create, setCreate] = useState(false);
  const [error, setError] = useState(loadError);
  const [busy, setBusy] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [recent, setRecent] = useState(recentProjects);
  const [path, setPath] = useState("");
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const nextRecentFocus = useRef<number>(undefined);
  const form = useRef<HTMLFormElement>(null);

  useLayoutEffect(() => {
    const index = nextRecentFocus.current;
    if (index === undefined) return;
    nextRecentFocus.current = undefined;
    const controls = form.current?.querySelectorAll<HTMLButtonElement>("[data-remove-recent]");
    (controls?.[index] ?? form.current?.querySelector<HTMLButtonElement>("[type=submit]"))?.focus();
  });

  async function openProject(folder: string, projectName?: string) {
    if (busy || browsing) return;
    setBusy(true);
    setError("");
    try {
      const project = await accessProject(folder.trim(), projectName?.trim());
      location.assign(project.url);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void openProject(path, create ? name : undefined);
  }
  async function browse() {
    setBrowsing(true);
    setError("");
    try {
      const response = await fetch("/api/project-folder-picker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw Error((await response.text()).trim());
      if (response.status !== 204) {
        const { path: folder }: { path: string } = await response.json();
        if (create) setParent(folder);
        setPath(create ? projectPath(folder, name) : folder);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBrowsing(false);
    }
  }
  function removeRecent(index: number) {
    const remaining = recent.filter((_, i) => i !== index);
    if (!saveRecentProjects(remaining)) {
      setError("Could not update recent projects in this browser.");
      return;
    }
    nextRecentFocus.current = Math.min(index, remaining.length - 1);
    setRecent(remaining);
    setError("");
  }

  return (
    <main className="world-picker">
      <form ref={form} onSubmit={submit} className="world-dialog" autoComplete="off">
        <h1>{create ? "Create project" : "Open project"}</h1>
        <fieldset disabled={busy || browsing}>
          {create && (
            <label>
              Project name
              <input
                name="project-name"
                autoComplete="off"
                data-1p-ignore=""
                required
                value={name}
                onChange={(event) => {
                  const value = event.target.value;
                  setName(value);
                  if (parent) setPath(projectPath(parent, value));
                }}
              />
            </label>
          )}
          <label>
            {create ? "New project folder" : "Project folder or JSON file"}
            <input
              name="path"
              autoComplete="off"
              data-1p-ignore=""
              required
              spellCheck={false}
              placeholder="/path/to/project"
              value={path}
              onChange={(event) => {
                setParent("");
                setPath(event.target.value);
              }}
            />
          </label>
          <div className="world-actions">
            <button
              type="button"
              onClick={() => {
                setCreate(!create);
                setPath("");
                setParent("");
                setError("");
              }}
            >
              {create ? "Open existing project" : "Create new project"}
            </button>
            {/Mac/.test(navigator.platform) && (
              <button type="button" onClick={browse}>
                Browse
              </button>
            )}
            <button type="submit" className="world-primary">
              {create ? "Create project" : "Open project"}
            </button>
          </div>
        </fieldset>
        {browsing && <p role="status">Choose a folder in the macOS dialog.</p>}
        {error && <p role="alert">{error}</p>}
        {recent.length > 0 && (
          <section aria-labelledby="recent-projects-title" aria-busy={busy}>
            <h2 id="recent-projects-title">Recent projects</h2>
            <ul className="project-recents">
              {recent.map((project, index) => (
                <li key={project.path}>
                  <button
                    type="button"
                    title={project.path}
                    disabled={busy || browsing}
                    onClick={() => void openProject(project.path)}
                  >
                    {project.name}
                  </button>
                  <button
                    type="button"
                    data-remove-recent
                    aria-label={`Remove ${project.name} from recent projects`}
                    disabled={busy || browsing}
                    onClick={() => removeRecent(index)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </form>
    </main>
  );
}
