import { inDesktop, editorWrite } from "../desktop.js";
import { useLayoutEffect, useRef, useState, type FormEvent, type Ref } from "react";
import type { Workspace } from "../model.js";
import {
  accessProject,
  createDesktopStarter,
  recentProjects,
  saveRecentProjects,
} from "../project-access.js";

function projectPath(folder: string, name: string) {
  const basename = name
    .trim()
    .replace(/[<>:"/\\|?*]/g, "-")
    .replace(/[. ]+$/, "");
  return `${folder.replace(/\/$/, "")}/${basename || "New Project"}`;
}

export function SwitchProjectDialog({
  workspace,
  close,
}: {
  workspace: Workspace;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const unsaved = [...workspace.documents.values()].filter(
    (doc) => doc.hasSceneDraft || doc.hasPendingActorWrite,
  );
  const detached = workspace.detachedBlockouts.size > 0;
  const blocked = unsaved.length > 0 || detached;
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  function dismiss() {
    dialog.current?.close();
    close();
  }
  return (
    <dialog
      ref={dialog}
      className="modal world-dialog world-styled-dialog project-switch-dialog"
      aria-labelledby="switch-project-title"
      aria-describedby="switch-project-description"
      onCancel={(event) => {
        event.preventDefault();
        cancelButton.current?.click();
      }}
    >
      <h2 id="switch-project-title">Switch project</h2>
      {blocked ? (
        <>
          <p id="switch-project-description">
            Resolve unsaved changes in <strong>{workspace.snapshot.project.name}</strong> before
            switching projects.
          </p>
          {unsaved.length > 0 && (
            <>
              <p>Return to these scenes to save or undo your edits.</p>
              <ul>
                {unsaved.map((doc) => (
                  <li key={doc.scene.id}>{doc.scene.name}</li>
                ))}
              </ul>
            </>
          )}
          {detached && (
            <p>
              Review Detached drafts in the inspector. Download any drafts you want to keep before
              discarding them.
            </p>
          )}
          <div className="world-actions">
            <button ref={cancelButton} type="button" onClick={dismiss}>
              Return to project
            </button>
          </div>
        </>
      ) : (
        <>
          <p id="switch-project-description">
            Opening another project will close <strong>{workspace.snapshot.project.name}</strong>.
          </p>
          <ProjectPicker error="" switchDialog={{ dismiss, cancelButton }} />
        </>
      )}
    </dialog>
  );
}

export function ProjectPicker({
  error: loadError,
  switchDialog,
}: {
  error: string;
  switchDialog?: { dismiss: () => void; cancelButton: Ref<HTMLButtonElement> };
}) {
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
  const panelTrigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (busy || browsing) return;
    panelTrigger.current?.focus();
    panelTrigger.current = null;
  }, [busy, browsing]);

  const [destination, setDestination] = useState<Awaited<ReturnType<typeof accessProject>>>();
  const createdProject = create && destination?.name;
  useLayoutEffect(() => {
    if (!destination) return;
    try {
      location.assign(destination.url);
    } catch (err) {
      setDestination(undefined);
      setError((err as Error).message);
      setBusy(false);
    }
  }, [destination]);
  const request = useRef<AbortController>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);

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
      const controller = new AbortController();
      request.current = controller;
      const project = await accessProject(folder.trim(), projectName?.trim(), controller.signal);
      if (controller.signal.aborted) return;
      setDestination(project);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void openProject(path, create ? name : undefined);
  }
  async function browse(trigger: HTMLButtonElement) {
    panelTrigger.current = trigger;
    setBrowsing(true);
    setError("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await editorWrite("/api/project-folder-picker", {
        signal: controller.signal,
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
  async function startThreadvale(trigger: HTMLButtonElement) {
    panelTrigger.current = trigger;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const project = await createDesktopStarter(controller.signal);
      if (controller.signal.aborted) return;
      if (project) setDestination(project);
      else setBusy(false);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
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
    <form ref={form} onSubmit={submit} className="world-dialog" autoComplete="off">
      {!switchDialog && <h1>{create ? "Create project" : "Open project"}</h1>}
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
          {inDesktop() && !switchDialog && !create && (
            <button type="button" onClick={(event) => void startThreadvale(event.currentTarget)}>
              Create Threadvale in folder…
            </button>
          )}
          {/Mac/.test(navigator.platform) && (
            <button type="button" onClick={(event) => void browse(event.currentTarget)}>
              Browse
            </button>
          )}
          {!switchDialog && (
            <button type="submit" className="world-primary">
              {create ? "Create project" : "Open project"}
            </button>
          )}
        </div>
      </fieldset>
      {busy && switchDialog && (
        <p role="status">
          {createdProject
            ? `Created ${createdProject}. Opening project…`
            : create
              ? "Creating project…"
              : "Opening project…"}
        </p>
      )}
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
                  onClick={() => {
                    if (!switchDialog) {
                      void openProject(project.path);
                      return;
                    }
                    setCreate(false);
                    setParent("");
                    setPath(project.path);
                    setError("");
                    form.current?.querySelector<HTMLButtonElement>("[type=submit]")?.focus();
                  }}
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
      {switchDialog && (
        <div className="world-actions project-switch-actions">
          <button
            ref={switchDialog.cancelButton}
            type="button"
            disabled={busy && create && !createdProject}
            onClick={() => {
              // Aborting the API request alone cannot stop the subsequent document load.
              if (destination) window.stop();
              switchDialog.dismiss();
            }}
          >
            {createdProject ? "Stay in current project" : "Cancel"}
          </button>
          <button type="submit" className="world-primary" disabled={busy || browsing}>
            {create ? "Create and switch" : "Switch project"}
          </button>
        </div>
      )}
    </form>
  );
}
