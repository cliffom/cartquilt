import { Fieldset, FieldLabel, Input } from "./ui/fields.js";
import { DialogSurface, ActionButton, Button } from "./ui/controls.js";
import { Folder, FolderOpen, Plus } from "lucide-react";
import { inDesktop } from "../desktop.js";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type Ref,
} from "react";
import type { Workspace } from "../model.js";
import {
  accessProject,
  launchDesktopProject,
  pickProjectFolder,
  recentProjects,
  listenForProjectCommands,
  type ProjectFileCommand,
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
  command,
  close,
}: {
  workspace: Workspace;
  command?: ProjectFileCommand;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const unsaved = [...workspace.documents.values()].filter((doc) => doc.hasUnresolvedEdits);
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
    <DialogSurface
      ref={dialog}
      className="modal world-dialog world-styled-dialog project-switch-dialog"
      aria-labelledby="switch-project-title"
      aria-describedby="switch-project-description"
      onCancel={(event) => {
        event.preventDefault();
        cancelButton.current?.click();
      }}
    >
      <h2 id="switch-project-title">
        {command?.action === "new" ? "New project" : command ? "Open project" : "Switch project"}
      </h2>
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
            <ActionButton variant="plain" ref={cancelButton} type="button" onClick={dismiss}>
              Return to project
            </ActionButton>
          </div>
        </>
      ) : (
        <>
          <p id="switch-project-description">
            Opening another project will close <strong>{workspace.snapshot.project.name}</strong>.
          </p>
          <ProjectPicker error="" command={command} switchDialog={{ dismiss, cancelButton }} />
        </>
      )}
    </DialogSurface>
  );
}

export function ProjectPicker({
  error: loadError,
  command,
  switchDialog,
}: {
  error: string;
  command?: ProjectFileCommand;
  switchDialog?: { dismiss: () => void; cancelButton: Ref<HTMLButtonElement> };
}) {
  const [action, setAction] = useState<"open" | "new">();
  const create = action === "new";
  const openButton = useRef<HTMLButtonElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const returnTo = useRef<"open" | "new">("open");
  useLayoutEffect(() => {
    if (action) firstField.current?.focus();
    else (returnTo.current === "open" ? openButton : newButton).current?.focus();
  }, [action]);
  const [error, setError] = useState(loadError);
  const [pending, setPending] = useState<"open" | "new">();
  const busy = pending !== undefined;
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
  const createdProject = pending === "new" && destination?.name;
  useLayoutEffect(() => {
    if (!destination) return;
    try {
      location.assign(destination.url);
    } catch (err) {
      setDestination(undefined);
      setError((err as Error).message);
      setPending(undefined);
    }
  }, [destination]);
  const request = useRef<AbortController>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);

  useLayoutEffect(() => {
    const index = nextRecentFocus.current;
    if (index === undefined) return;
    nextRecentFocus.current = undefined;
    const controls = form.current?.querySelectorAll<HTMLButtonElement>("[data-remove-recent]");
    (controls?.[index] ?? openButton.current)?.focus();
  });

  async function openProject(
    operation: "open" | "new",
    load: (signal: AbortSignal) => ReturnType<typeof launchDesktopProject>,
    trigger?: HTMLButtonElement,
    dismissOnCancel = false,
  ) {
    if (busy || browsing || request.current) return;
    panelTrigger.current = trigger ?? null;
    setPending(operation);
    setError("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const project = await load(controller.signal);
      if (controller.signal.aborted) return;
      if (project) setDestination(project);
      else {
        setPending(undefined);
        if (dismissOnCancel) switchDialog?.dismiss();
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : String(err));
      setPending(undefined);
    } finally {
      request.current = null;
    }
  }
  function chooseAction(next: "open" | "new", trigger: HTMLButtonElement) {
    if (inDesktop()) {
      void openProject(next, (signal) => launchDesktopProject(next, signal), trigger);
      return;
    }
    returnTo.current = next;
    setAction(next);
    setPath("");
    setParent("");
    setError("");
  }
  const runFileCommand = useEffectEvent((file: ProjectFileCommand) => {
    if (busy || browsing || action) return;
    if (file.action === "recent") {
      void openProject("open", (signal) => accessProject(file.path, undefined, signal));
    } else if (inDesktop()) {
      void openProject(
        file.action,
        (signal) => launchDesktopProject(file.action, signal),
        undefined,
        true,
      );
    } else {
      (file.action === "new" ? newButton : openButton).current?.click();
    }
  });
  useEffect(() => {
    if (command) runFileCommand(command);
  }, [command]);
  const launcher = !switchDialog;
  useEffect(() => {
    if (launcher) return listenForProjectCommands(runFileCommand);
  }, [launcher]);
  function cancelForm() {
    setAction(undefined);
    setName("");
    setError("");
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action)
      void openProject(action, (signal) =>
        accessProject(path.trim(), create ? name.trim() : undefined, signal),
      );
  }
  async function browse(trigger: HTMLButtonElement) {
    panelTrigger.current = trigger;
    setBrowsing(true);
    setError("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const folder = await pickProjectFolder(controller.signal);
      if (folder && !controller.signal.aborted) {
        if (create) setParent(folder);
        setPath(create ? projectPath(folder, name) : folder);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      request.current = null;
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
    <form
      ref={form}
      aria-busy={busy || browsing}
      onSubmit={submit}
      className="world-dialog"
      autoComplete="off"
      onKeyDown={(event) => {
        if (!switchDialog && action && !busy && !browsing && event.key === "Escape") {
          event.preventDefault();
          cancelForm();
        }
      }}
    >
      {!switchDialog && (
        <h1 className="launcher-brand">
          <img src="/cartquilt-64.png" width="48" height="48" alt="" />
          Cartquilt
        </h1>
      )}
      {!action ? (
        <div className="launcher-actions">
          <ActionButton
            variant="plain"
            icon={<FolderOpen size={17} aria-hidden="true" />}
            type="button"
            ref={openButton}
            disabled={busy}
            onClick={(event) => chooseAction("open", event.currentTarget)}
          >
            Open Project…
          </ActionButton>
          <ActionButton
            variant="plain"
            icon={<Plus size={17} aria-hidden="true" />}
            type="button"
            ref={newButton}
            disabled={busy}
            onClick={(event) => chooseAction("new", event.currentTarget)}
          >
            New Project…
          </ActionButton>
        </div>
      ) : (
        <Fieldset disabled={busy || browsing}>
          {create && (
            <FieldLabel>
              Project name
              <Input
                ref={firstField}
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
            </FieldLabel>
          )}
          <FieldLabel>
            {create ? "New project folder" : "Project folder or JSON file"}
            <Input
              ref={create ? undefined : firstField}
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
          </FieldLabel>
          <div className="world-actions">
            {!switchDialog && (
              <ActionButton variant="plain" type="button" onClick={cancelForm}>
                Cancel
              </ActionButton>
            )}
            {/Mac/.test(navigator.platform) && (
              <ActionButton
                variant="plain"
                type="button"
                onClick={(event) => void browse(event.currentTarget)}
              >
                Browse
              </ActionButton>
            )}
            {!switchDialog && (
              <ActionButton variant="primary" type="submit">
                {create ? "Create project" : "Open project"}
              </ActionButton>
            )}
          </div>
        </Fieldset>
      )}
      {!switchDialog && busy && !inDesktop() && (
        <p role="status">
          {createdProject
            ? `Created ${createdProject}. Opening project…`
            : pending === "new"
              ? "Creating project…"
              : "Opening project…"}
        </p>
      )}
      {!switchDialog && browsing && <p role="status">Choose a folder in the macOS dialog.</p>}
      {error && <p role="alert">{error}</p>}
      {!action && recent.length > 0 && (
        <section aria-labelledby="recent-projects-title" aria-busy={busy}>
          <h2 id="recent-projects-title">Recent projects</h2>
          <ul className="project-recents">
            {recent.map((project, index) => (
              <li key={project.path}>
                <Button
                  type="button"
                  title={project.path}
                  disabled={busy || browsing}
                  onClick={(event) =>
                    void openProject(
                      "open",
                      (signal) => accessProject(project.path, undefined, signal),
                      event.currentTarget,
                    )
                  }
                >
                  <Folder size={16} aria-hidden="true" />
                  <span>
                    {project.name}
                    {recent.some(
                      (other) => other.name === project.name && other.path !== project.path,
                    ) && <small>{project.path}</small>}
                  </span>
                </Button>
                <ActionButton
                  variant="plain"
                  type="button"
                  data-remove-recent
                  aria-label={`Remove ${project.name} from recent projects`}
                  disabled={busy || browsing}
                  onClick={() => removeRecent(index)}
                >
                  ×
                </ActionButton>
              </li>
            ))}
          </ul>
        </section>
      )}
      {switchDialog && (
        <div className="world-actions project-switch-actions">
          <ActionButton
            variant="plain"
            ref={switchDialog.cancelButton}
            type="button"
            disabled={pending === "new" && !createdProject}
            onClick={() => {
              // Aborting the API request alone cannot stop the subsequent document load.
              if (destination) window.stop();
              switchDialog.dismiss();
            }}
          >
            {createdProject ? "Stay in current project" : "Cancel"}
          </ActionButton>
          {action && (
            <ActionButton variant="primary" type="submit" disabled={busy || browsing}>
              {create ? "Create and switch" : "Open project"}
            </ActionButton>
          )}
        </div>
      )}
    </form>
  );
}
