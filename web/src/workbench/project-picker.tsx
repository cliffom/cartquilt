import { useNativeDialog } from "./ui/use-native-dialog.js";
import { Fieldset, FieldLabel, Input } from "./ui/fields.js";
import { AddActionButton, WorkbenchDialog, ActionButton } from "./ui/controls.js";
import { Folder, FolderOpen, X } from "lucide-react";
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
import { sceneModes, type SceneMode } from "../editor-route.js";
import type { Point, Workspace } from "../model.js";
import {
  accessProject,
  clearProjectOpening,
  launchDesktopProject,
  pickProjectFolder,
  recentProjects,
  listenForProjectCommands,
  rememberProjectOpening,
  type ProjectOpening,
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
  openDraft,
  positionDrafts,
  command,
  close,
}: {
  workspace: Workspace;
  openDraft: (sceneId: string, mode: SceneMode | "position") => void;
  positionDrafts: ReadonlyMap<string, Point>;
  command?: ProjectFileCommand;
  close: () => void;
}) {
  const cancelButton = useRef<HTMLButtonElement>(null);
  const nameCounts = new Map<string, number>();
  for (const { name } of workspace.snapshot.project.scenes)
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  const unsaved = [...workspace.documents.values()].flatMap((doc) => {
    const { id, name } = doc.scene;
    const drafts = doc.draftTargets;
    const targets: { id: SceneMode | "position"; label: string }[] = sceneModes.filter(({ id }) =>
      drafts.includes(id),
    );
    if (positionDrafts.has(id)) targets.push({ id: "position", label: "Map position" });
    const title = nameCounts.get(name) === 1 ? name : `${name} (${id})`;
    return targets.length ? [{ id, title, targets }] : [];
  });
  const detached = workspace.detachedBlockouts.size > 0;
  const blocked = unsaved.length > 0 || detached;
  const { dialogProps, close: dismiss } = useNativeDialog(close, {
    requestCancel: () => cancelButton.current?.click(),
  });
  return (
    <WorkbenchDialog
      {...dialogProps}
      className="world-dialog project-switch-dialog"
      aria-labelledby="switch-project-title"
      aria-describedby="switch-project-description"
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
              <p>Choose a draft to return to it.</p>
              <ul className="project-drafts">
                {unsaved.map(({ id: sceneId, title, targets }) => (
                  <li key={sceneId}>
                    <strong>{title}</strong>
                    <div className="world-actions">
                      {targets.map(({ id, label }) => (
                        <ActionButton
                          key={id}
                          aria-label={`${title} · ${label}`}
                          onClick={() => {
                            dismiss();
                            openDraft(sceneId, id);
                          }}
                        >
                          {label}
                        </ActionButton>
                      ))}
                    </div>
                  </li>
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
    </WorkbenchDialog>
  );
}

export function ProjectPicker({
  error: loadError,
  command,
  switchDialog,
  initialOpening,
}: {
  error: string;
  command?: ProjectFileCommand;
  switchDialog?: { dismiss: () => void; cancelButton: Ref<HTMLButtonElement> };
  initialOpening?: ProjectOpening;
}) {
  const [action, setAction] = useState<"open" | "new">();
  const create = action === "new";
  const openButton = useRef<HTMLButtonElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const returnTo = useRef<"open" | "new">("open");
  const starting = initialOpening !== undefined;
  useLayoutEffect(() => {
    if (starting) return;
    if (action) firstField.current?.focus();
    else (returnTo.current === "open" ? openButton : newButton).current?.focus();
  }, [action, starting]);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState<"open" | "new">();
  const [opening, setOpening] = useState<ProjectOpening>();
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
    rememberProjectOpening(destination, opening?.startedAt ?? Date.now());
    try {
      location.assign(destination.url);
    } catch (err) {
      clearProjectOpening();
      setDestination(undefined);
      setError((err as Error).message);
      setPending(undefined);
      setOpening(undefined);
    }
  }, [destination, opening?.startedAt]);
  useEffect(() => {
    function restorePicker(event: PageTransitionEvent) {
      if (!event.persisted) return;
      setDestination(undefined);
      setPending(undefined);
      setOpening(undefined);
    }
    window.addEventListener("pageshow", restorePicker);
    return () => window.removeEventListener("pageshow", restorePicker);
  }, []);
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
    load: (
      signal: AbortSignal,
      showOpening: (name?: string) => void,
    ) => ReturnType<typeof launchDesktopProject>,
    trigger?: HTMLButtonElement,
    options?: { name?: string; nativeDialog?: boolean; dismissOnCancel?: boolean },
  ) {
    if (starting || busy || browsing || request.current) return;
    panelTrigger.current = trigger ?? null;
    setPending(operation);
    setError("");
    let startedAt: number | undefined;
    function showOpening(name = options?.name) {
      if (name === "") {
        startedAt = undefined;
        setOpening(undefined);
        return;
      }
      startedAt = Date.now();
      setOpening({ name, startedAt });
    }
    if (!options?.nativeDialog) showOpening();
    const controller = new AbortController();
    request.current = controller;
    try {
      const project = await load(controller.signal, showOpening);
      if (controller.signal.aborted) return;
      if (project) {
        setOpening({ name: project.name, startedAt: startedAt ?? Date.now() });
        setDestination(project);
      } else {
        setOpening(undefined);
        setPending(undefined);
        if (options?.dismissOnCancel) switchDialog?.dismiss();
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : String(err));
      setOpening(undefined);
      setPending(undefined);
    } finally {
      request.current = null;
    }
  }
  function chooseAction(next: "open" | "new", trigger: HTMLButtonElement) {
    if (inDesktop()) {
      void openProject(
        next,
        (signal, opening) => launchDesktopProject(next, signal, opening),
        trigger,
        {
          nativeDialog: true,
        },
      );
      return;
    }
    returnTo.current = next;
    setAction(next);
    setPath("");
    setParent("");
    setError("");
  }
  const runFileCommand = useEffectEvent((file: ProjectFileCommand) => {
    if (starting || busy || browsing || action) return;
    if (file.action === "recent") {
      void openProject("open", (signal) => accessProject(file.path, undefined, signal), undefined, {
        name: recent.find((project) => project.path === file.path)?.name,
      });
    } else if (inDesktop()) {
      void openProject(
        file.action,
        (signal, opening) => launchDesktopProject(file.action, signal, opening),
        undefined,
        { nativeDialog: true, dismissOnCancel: true },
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
    if (action) {
      const submitter = (e.nativeEvent as SubmitEvent).submitter;
      void openProject(
        action,
        (signal) => accessProject(path.trim(), create ? name.trim() : undefined, signal),
        submitter instanceof HTMLButtonElement ? submitter : undefined,
        { name: create ? name.trim() || undefined : undefined },
      );
    }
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

  const picker = (
    <form
      ref={form}
      aria-busy={starting || busy || browsing}
      inert={starting}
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
        <div className="launcher-actions ui-launchers">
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
          <AddActionButton
            variant="plain"
            iconSize={17}
            type="button"
            ref={newButton}
            disabled={busy}
            onClick={(event) => chooseAction("new", event.currentTarget)}
          >
            New Project…
          </AddActionButton>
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
      {!switchDialog && browsing && <p role="status">Choose a folder in the macOS dialog.</p>}
      {(error ?? loadError) && <p role="alert">{error ?? loadError}</p>}
      {!action && recent.length > 0 && (
        <section aria-labelledby="recent-projects-title" aria-busy={busy}>
          <h2 id="recent-projects-title">Recent projects</h2>
          <ul className="project-recents">
            {recent.map((project, index) => (
              <li key={project.path}>
                <ActionButton
                  variant="plain"
                  type="button"
                  fullWidth
                  title={project.path}
                  disabled={busy || browsing}
                  onClick={(event) =>
                    void openProject(
                      "open",
                      (signal) => accessProject(project.path, undefined, signal),
                      event.currentTarget,
                      { name: project.name },
                    )
                  }
                  icon={<Folder size={16} aria-hidden="true" />}
                >
                  {project.name}
                  {recent.some(
                    (other) => other.name === project.name && other.path !== project.path,
                  ) && <small>{project.path}</small>}
                </ActionButton>
                <ActionButton
                  variant="plain"
                  type="button"
                  data-remove-recent
                  aria-label={`Remove ${project.name} from recent projects`}
                  disabled={busy || browsing}
                  onClick={() => removeRecent(index)}
                >
                  <X size={16} aria-hidden="true" />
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
              if (destination) {
                window.stop();
                clearProjectOpening();
              }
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
  if (switchDialog) return picker;
  const phase = pending === "new" && !destination ? "Creating" : "Opening";
  return (
    <main className="world-picker" data-starting={starting || undefined}>
      <div className="world-picker-content">{picker}</div>
      <ProjectOpeningStatus opening={initialOpening ?? opening} phase={phase} />
    </main>
  );
}

function ProjectOpeningStatus({
  opening,
  phase,
}: {
  opening?: ProjectOpening;
  phase: "Creating" | "Opening";
}) {
  const startedAt = opening?.startedAt;
  const [visibleSince, setVisibleSince] = useState<number>();
  useEffect(() => {
    if (startedAt === undefined) return;
    const timer = window.setTimeout(
      () => setVisibleSince(startedAt),
      Math.max(0, 200 - (Date.now() - startedAt)),
    );
    return () => window.clearTimeout(timer);
  }, [startedAt]);
  return (
    <div className="project-opening-status" role="status" aria-atomic="true">
      {opening && visibleSince === startedAt && (
        <div className="project-opening-card">
          <span className="project-opening-icon">
            <FolderOpen size={18} aria-hidden="true" />
          </span>
          <div className="project-opening-detail">
            <strong>
              {phase} {opening.name || "project"}…
            </strong>
            <div className="project-opening-track" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
