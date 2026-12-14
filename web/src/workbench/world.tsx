import { TooltipButton } from "./tooltip-button.js";
import { ProposalReview } from "./proposal-review.js";
import { CommandSearch } from "./ui/command-search.js";
import { searchRooms, shortRoomList } from "./room-search.js";
import { suspendToolbarPopover } from "./ui/toolbar.js";
import { downloadDraft, draftKind } from "./draft-download.js";
import { ActorReceipts, type ExternalSave } from "./actor-receipts.js";
import { ExternalWorldReview } from "./external-world-review.js";
import { describeExternalWorld, samePosition, worldPositionDrafts } from "../world-refresh.js";
import { TilesetChanges } from "./tileset-update.js";
import {
  capturePlaytest,
  startPlaytest,
  type PlaytestRecording,
  type PlaytestSnapshot,
} from "../playtest.js";
import { ToastRegion } from "./ui/toast-region.js";
import { PopoverChoice } from "./ui/popover-choice.js";
import { defaultView, matchesView, startingScene, type WorldView } from "../world-settings.js";
import { SettingsAction } from "./settings-action.js";
import {
  AddActionButton,
  ActionButton,
  Disclosure,
  InspectorHeading,
  SegmentedChoice,
  DisclosureSurface,
} from "./ui/controls.js";
import { WorldControls } from "./world-controls.js";
import {
  clearProjectOpening,
  listenForProjectCommands,
  readProjectOpening,
  syncRecentProjectMenu,
  type ProjectFileCommand,
} from "../project-access.js";
import type { SceneListChoice } from "../desktop-bindings/cartquilt/cmd/cartquilt/desktop/models.js";
import { inDesktop } from "../desktop.js";
import {
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useMemo,
  useState,
  useSyncExternalStore,
  type Ref,
} from "react";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Ellipsis,
  Grid2X2,
  Plus,
} from "lucide-react";
import { sceneTypes } from "../blockout-model.js";
import { connectionRoomLabels } from "./connection-room-labels.js";
import { connectionLabel, sceneConnections } from "../connections.js";
import {
  type EditorRoute,
  type SceneMode,
  editorURL,
  projectRoot,
  readEditorRoute,
} from "../editor-route.js";
import { type Point, type SceneDocument, type Snapshot, Workspace } from "../model.js";
import { setKeyboardFocus } from "./focus-input.js";
import { useBeforeUnload } from "./use-before-unload.js";
import { ConfirmationDialog } from "./confirmation-dialog.js";
import { ProjectPicker, SwitchProjectDialog } from "./project-picker.js";
import { EditDialog, type EditTarget } from "./world-edit.js";
import { placeSceneCard } from "./world-placement.js";
import {
  SceneActionItems,
  SceneContextMenu,
  sceneMenuTrigger,
  sceneActionForChoice,
  type SceneAction,
  type SceneMenuTarget,
} from "./world-scene-menu.js";
import { LiveProject, type Proposal, type DesktopCommand } from "./live-project.js";
import { WorldMap } from "./world-map.js";
import { SaveStatus } from "./save-status.js";
import { actorMoveVisible, finishActorPosition } from "./actor-inspector.js";
import { SceneDesk } from "./scene-desk.js";
import { readProjectSnapshot, RevisionConflict, saveWorldEdit } from "./world-service.js";
import "./world.css";
import "./scene.css";

const WorldHandoffDialog = lazy(() => import("./world-handoff-dialog.js"));

function historyIndex(state: unknown) {
  if (
    state &&
    typeof state === "object" &&
    "cartquiltIndex" in state &&
    typeof state.cartquiltIndex === "number"
  )
    return state.cartquiltIndex;
}

function historyShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.shiftKey) return;
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  if (mac ? !event.metaKey || event.altKey : !event.altKey || event.metaKey) return;
  if (mac && event.key === "[") return -1;
  if (mac && event.key === "]") return 1;
  // Modified arrows belong to the text cursor when editing a field.
  if (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable]"))
    return;
  if (event.key === "ArrowLeft") return -1;
  if (event.key === "ArrowRight") return 1;
}

function visibleURL() {
  return location.pathname + location.search + location.hash;
}

const sceneEditingWidth = "(min-width: 1024px)";

function subscribeToSceneWidth(changed: () => void) {
  const query = window.matchMedia(sceneEditingWidth);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

function canEditScene() {
  return window.matchMedia(sceneEditingWidth).matches;
}

// A room found outside the active filters stays visible only while selected.
function includeSelection(workspace: Workspace, id?: string) {
  const view = workspace.worldView;
  const target = id && workspace.snapshot.project.scenes.find((scene) => scene.id === id);
  const revealed = target && !matchesView(target, view) ? target.id : "";
  if (revealed !== view.revealed) workspace.worldView = { ...view, revealed };
}

function showSceneInView(workspace: Workspace, id: string | undefined) {
  const view = workspace.worldView;
  if (!id || (!view.region && !view.floor)) return;
  const scene = workspace.snapshot.project.scenes.find((s) => s.id === id);
  if (scene && id !== view.revealed && !matchesView(scene, view))
    workspace.worldView = { ...view, region: "", floor: "" };
}

function ConnectionEntry({
  name,
  position,
  direction,
  routes,
  edit,
  reveal,
}: {
  name: string;
  position: Point;
  direction: "incoming" | "outgoing";
  routes: { id: string; sceneId: string; label: string; accessibleName?: string }[];
  edit: () => void;
  reveal: (id: string) => void;
}) {
  const Arrow = direction === "incoming" ? ArrowLeft : ArrowRight;
  return (
    <div className="world-connection-entry">
      <ActionButton
        variant="plain"
        className="world-connection-name"
        type="button"
        onClick={edit}
        trailing={
          <small>
            ({position.x}, {position.y})
          </small>
        }
      >
        {name}
      </ActionButton>
      {routes.length > 0 && (
        <ul className="world-connection-routes">
          {routes.map((route) => (
            <li key={route.id}>
              <ActionButton
                variant="plain"
                type="button"
                fullWidth
                aria-label={route.accessibleName}
                onClick={() => reveal(route.sceneId)}
                icon={<Arrow size={14} aria-hidden="true" />}
              >
                {route.label}
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function WorldWorkbench() {
  const [w, setWorld] = useState<Workspace>(),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [opening] = useState(() => ({
    handoff: readProjectOpening(),
    startedAt: Date.now(),
  }));
  const [target, setTarget] = useState<EditTarget>(),
    [, draw] = useState(0);
  const [revealScene, setRevealScene] = useState<{ id: string; focusEntrance?: boolean }>();
  const [destinationSetup, setDestinationSetup] = useState<{
    sourceId: string;
    sceneId: string;
    resumable?: boolean;
  }>();
  const [notice, setNotice] = useState<{ text: string; temporary?: boolean }>();
  useEffect(() => {
    if (!notice?.temporary) return;
    const timer = window.setTimeout(() => setNotice(undefined), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [linkPreview, setLinkPreview] = useState<Extract<Proposal, { kind: "Connection" }>>();
  const [proposal, setProposal] = useState<Proposal>();
  const [acknowledged, setAcknowledged] = useState<string>();
  const [compareLink, setCompareLink] = useState<string>();
  const reviewReturn = useRef<{
    route: EditorRoute;
    trigger: HTMLElement | null;
    camera: Workspace["camera"];
    scope: "world" | "scene";
    previewRoute?: EditorRoute;
    previewScene?: string;
    previousMode?: SceneMode;
  }>(undefined);
  const canvasProposal =
    !proposal?.stale && (proposal?.kind === "Blockout" || proposal?.kind === "Terrain")
      ? proposal
      : undefined;
  const [handoff, setHandoff] = useState<"export" | "routes" | "save-route">();
  const [handoffMounted, setHandoffMounted] = useState(false);
  const handoffTrigger = useRef<HTMLButtonElement>(null);
  function openHandoff(mode: NonNullable<typeof handoff>, trigger: HTMLButtonElement) {
    handoffTrigger.current = trigger;
    setHandoffMounted(false);
    setHandoff(mode);
  }
  const [routeRecording, setRouteRecording] = useState<{
    recording: PlaytestRecording;
    destinationSceneId: string;
  }>();
  const [play, setPlaySnapshot] = useState<PlaytestSnapshot>();
  const [blockoutOnly, setBlockoutOnly] = useState(false);
  const editingAvailable = useSyncExternalStore(subscribeToSceneWidth, canEditScene);
  const [spawnPlacement, setSpawnPlacement] = useState<{
    from: EditorRoute;
    selected?: string;
    inspectorScope: "world" | "scene";
    trigger: HTMLButtonElement | null;
  }>();
  const playSession = play && {
    snapshot: play,
    placeSpawn: editingAvailable && !proposal ? beginSpawnPlacement : undefined,
    retainRouteRecording: (recording: PlaytestRecording, destinationSceneId: string) =>
      setRouteRecording({ recording, destinationSceneId }),
    routeRecording: routeRecording?.recording,
    saveRouteOpen: handoff === "save-route",
    openSaveRoute: (trigger: HTMLButtonElement) => openHandoff("save-route", trigger),
    blockoutOnly,
    setBlockoutOnly,
    tileImageVersions: w?.snapshot.tileImageVersions,
  };
  function setPlay(snapshot?: PlaytestSnapshot, initialBlockoutOnly = false) {
    if (!snapshot && handoff === "save-route") setHandoff(undefined);
    setPlaySnapshot(snapshot);
    setBlockoutOnly(initialBlockoutOnly);
  }
  // Spawn placement borrows Blockout until the creator confirms the marker.
  const mode = w?.selected && !spawnPlacement ? w.sceneMode(w.selected) : "blockout";
  const routeFocus = useRef<{
    desk: EditorRoute["desk"];
    trigger?: HTMLElement | null;
    canvas?: boolean;
    keyboard?: boolean;
    projectOpened?: boolean;
    draft?: boolean;
  }>(undefined);
  const keyboardHistoryIndex = useRef<number>(undefined);
  const entry = useRef<{ route: EditorRoute; url: string; index: number }>(undefined);
  const [switchingProject, setSwitchingProject] = useState<ProjectFileCommand | "choose">();
  const switchReturnFocus = useRef<HTMLElement | null>(null);
  const [savingScene, setSavingScene] = useState(false);
  const [saveStatusHost, setSaveStatusHost] = useState<HTMLDivElement | null>(null);
  const [inspectorScope, setInspectorScope] = useState<"world" | "scene">("scene");
  const [sceneMenu, setSceneMenu] = useState<SceneMenuTarget>();
  const [nativeMenuReady, setNativeMenuReady] = useState(false);
  const onNativeSceneChoice = useEffectEvent((choice: SceneListChoice) => {
    if (!sceneMenu?.nativeInvocation || choice.invocation !== sceneMenu.nativeInvocation) return;
    setSceneMenu(undefined);
    const action = sceneActionForChoice(choice.action);
    if (
      action &&
      sceneMenu.trigger.isConnected &&
      w?.desk === "world" &&
      w.selected === sceneMenu.id &&
      !workbench.current?.querySelector("dialog[open]")
    ) {
      runSceneAction(action, sceneMenu.id, sceneMenu.trigger);
    }
  });
  useEffect(() => {
    if (!inDesktop()) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void import("../desktop-scene-menu.js")
      .then(({ listenForSceneChoices }) => {
        if (!active) return;
        unsubscribe = listenForSceneChoices(onNativeSceneChoice);
        setNativeMenuReady(true);
      })
      .catch((error) => console.error("Could not initialize the native scene menu", error));
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);
  const [keyboardMove, setKeyboardMove] = useState<{ id: string; point: Point }>();
  const [dragPreview, setDragPreview] = useState<{ id: string; point: Point }>();
  const [pendingMove, setPendingMove] = useState<{ id: string; point: Point }>();
  const [pendingExternal, setExternal] = useState<{ snapshot: Snapshot; baseRevision: string }>();
  const [externalSave, setExternalSave] = useState<ExternalSave>();
  const [reviewExternal, setReviewExternal] = useState(false);
  const external =
    pendingExternal?.baseRevision === w?.snapshot.revision ? pendingExternal?.snapshot : undefined;
  const externalRevision = external?.revision;
  const positionDrafts = w ? worldPositionDrafts(w) : new Map<string, Point>();
  const positionAction = useRef<HTMLButtonElement>(null);
  const draftPositionsForReview = new Map(positionDrafts);
  for (const move of [keyboardMove, dragPreview]) {
    const original = move && w?.snapshot.project.scenes.find(({ id }) => id === move.id);
    if (move && original && !samePosition(move.point, original.world))
      draftPositionsForReview.set(move.id, move.point);
  }
  const externalChanges =
    w && external && externalRevision
      ? describeExternalWorld(w, external, draftPositionsForReview)
      : [];
  const view = w?.worldView ?? defaultView;
  function setView(next: WorldView) {
    if (w) {
      w.worldView =
        next.region !== view.region || next.floor !== view.floor ? { ...next, revealed: "" } : next;
      changed();
    }
  }
  const [moveFailure, setMoveFailure] = useState<{ revision: string; message: string }>();
  const moveError =
    moveFailure?.revision === w?.snapshot.revision ? moveFailure?.message : undefined;
  const busy = savingScene || !!pendingMove;
  const dirtySceneIds = w?.dirtySceneIds ?? new Set<string>();
  const draftCount = w
    ? [...w.documents.values()].reduce((n, doc) => n + doc.draftTargets.length, positionDrafts.size)
    : 0;
  const hasDraft = dirtySceneIds.size > 0 || (w?.detachedBlockouts.size ?? 0) > 0;
  const sceneHeading = useRef<HTMLHeadingElement>(null);
  const activeStroke = useRef(false);
  const workbench = useRef<HTMLDivElement>(null);
  const [suspended, setSuspended] = useState<{
    dialogs: HTMLDialogElement[];
    focus: HTMLElement | null;
  }>();
  const draftHeading = useRef<HTMLHeadingElement>(null);
  const [draftFocus, setDraftFocus] = useState<"detached" | "discarded">();
  const mapArea = useRef<HTMLDivElement>(null);
  const inspectorHeading = useRef<HTMLHeadingElement>(null);
  const guidedEntrance = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(undefined);
  useLayoutEffect(() => {
    if (target || returnFocus.current === undefined) return;
    // Restore focus after the modal unmounts, before the next keyboard action.
    const trigger = returnFocus.current;
    returnFocus.current = undefined;
    // WebKit can leave body active when a dialog is opened by pointer.
    const focus =
      trigger?.isConnected && trigger !== document.body
        ? trigger
        : (sceneHeading.current ??
          inspectorHeading.current ??
          mapArea.current?.querySelector<HTMLButtonElement>(".world-first-scene") ??
          mapArea.current?.querySelector("h2"));
    focus?.focus({ preventScroll: true });
  }, [target]);
  const switchUnavailable = busy || !!suspended?.dialogs.length || !!keyboardMove || !!dragPreview;
  function switchProject(
    trigger: HTMLElement | null,
    command: ProjectFileCommand | "choose" = "choose",
  ) {
    if (
      !w ||
      switchUnavailable ||
      activeStroke.current ||
      workbench.current?.querySelector("dialog[open]")
    )
      return;
    switchReturnFocus.current = trigger;
    setSwitchingProject(command);
  }
  const onSwitchCommand = useEffectEvent((command: ProjectFileCommand) => {
    switchProject(
      document.activeElement instanceof HTMLElement ? document.activeElement : null,
      command,
    );
  });
  useEffect(() => {
    syncRecentProjectMenu();
    return listenForProjectCommands(onSwitchCommand);
  }, []);
  const applyInitialRoute = useEffectEvent((world: Workspace) => {
    navigate(world, readEditorRoute(location), "replace");
  });
  const onHistory = useEffectEvent((event: PopStateEvent) => {
    const current = entry.current;
    if (!w || !current) return;
    // Native fragment navigation adds a history entry without our state.
    const index = historyIndex(event.state) ?? current.index + 1;
    const fromKeyboard = keyboardHistoryIndex.current === index;
    keyboardHistoryIndex.current = undefined;
    if (historyIndex(event.state) === undefined)
      history.replaceState({ cartquiltIndex: index }, "", visibleURL());
    if (current.url === visibleURL()) {
      current.index = index;
      return;
    }
    if (
      busy ||
      activeStroke.current ||
      target ||
      workbench.current?.querySelector("dialog[open]") ||
      suspended?.dialogs.length
    ) {
      // Keep the open form and its draft. Undo the history traversal without rewriting its entries.
      if (index !== current.index) history.go(current.index - index);
      else history.replaceState({ cartquiltIndex: current.index }, "", current.url);
      return;
    }
    navigate(w, readEditorRoute(location), "replace", { index, keyboard: fromKeyboard });
    changed();
  });
  useEffect(() => {
    function pop(event: PopStateEvent) {
      onHistory(event);
    }
    function keydown(event: KeyboardEvent) {
      const current = entry.current;
      if (!current) return;
      if (
        event.key === "Backspace" &&
        event.target instanceof HTMLButtonElement &&
        event.target.closest(".world-map-toolbar")
      ) {
        event.preventDefault();
        return;
      }
      const direction = historyShortcut(event);
      if (!direction) return;
      event.preventDefault();
      event.stopPropagation();
      keyboardHistoryIndex.current = current.index + direction;
      history.go(direction);
    }
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("popstate", pop);
    };
  }, []);
  useEffect(() => {
    // Fast Refresh can replay this effect after a workspace already owns live drafts.
    if (!loading) return;
    clearProjectOpening();
    let active = true;
    async function start() {
      try {
        if (!new URLSearchParams(location.search).has("open")) {
          const snapshot = await readProjectSnapshot();
          if (active) {
            const world = snapshot && new Workspace(snapshot);
            if (world) {
              applyInitialRoute(world);
              if (opening.handoff) routeFocus.current = { desk: world.desk, projectOpened: true };
            } else if (projectRoot(location.pathname) !== "/") {
              setError("Could not open the workspace. Choose a project to try again.");
            }
            setHandoff(undefined);
            setRouteRecording(undefined);
            setWorld(world);
            if (world) document.title = `${world.snapshot.project.name} · Cartquilt`;
          }
        }
      } catch (err) {
        if (active) setError((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }
    void start();
    return () => {
      active = false;
    };
  }, [loading, opening]);
  useBeforeUnload(!!hasDraft || !!w?.layoutDirty || busy);
  function recordRoute(route: EditorRoute, action: "push" | "replace", index?: number) {
    const url = editorURL(projectRoot(location.pathname), route);
    const previousIndex = index ?? entry.current?.index ?? historyIndex(history.state) ?? 0;
    const push = action === "push" && url !== visibleURL();
    const nextIndex = push ? previousIndex + 1 : previousIndex;
    const state = { cartquiltIndex: nextIndex };
    if (push) {
      keyboardHistoryIndex.current = undefined;
      history.pushState(state, "", url);
    } else if (url !== visibleURL() || historyIndex(history.state) !== nextIndex)
      history.replaceState(state, "", url);
    entry.current = { route, url, index: nextIndex };
  }

  function navigate(
    world: Workspace,
    route: EditorRoute,
    action: "push" | "replace" | "temporary",
    traversal?: { index: number; keyboard: boolean },
  ) {
    // Same-document history can unmount the inspector without a native blur.
    // Finish a valid coordinate against the old scene before changing routes.
    finishActorPosition();
    setSpawnPlacement(undefined);
    setSceneMenu(undefined);
    setInspectorScope("scene");
    const unavailable = route.sceneId !== undefined && !world.documents.has(route.sceneId);
    const next: EditorRoute = unavailable ? { desk: "world" } : route;
    const deskChanged = world.desk !== next.desk;
    const sceneChanged = world.selected !== next.sceneId;
    if (deskChanged || sceneChanged || next.desk !== "scene" || next.mode !== "sprites")
      world.actorHandoff.clear();
    if (deskChanged || (next.desk === "scene" && sceneChanged)) {
      setHandoff(undefined);
    }
    if (next.desk === "scene") {
      if (deskChanged || sceneChanged) world.openScene(next.sceneId, true);
      if (action !== "temporary") world.sceneModes.set(next.sceneId, next.mode);
    } else {
      world.desk = "world";
      world.selected = next.sceneId ?? world.snapshot.project.scenes[0]?.id;
      includeSelection(world, next.sceneId);
    }
    // Direct scene URLs leave initial focus to the browser.
    if (entry.current && (deskChanged || (next.desk === "scene" && sceneChanged))) {
      routeFocus.current = { desk: next.desk, keyboard: traversal?.keyboard };
    }
    if (entry.current?.route.desk !== next.desk || sceneChanged) {
      setRevealScene(
        entry.current &&
          next.desk === "world" &&
          next.sceneId &&
          (world.worldView.revealed || world.snapshot.project.scenes.length > shortRoomList)
          ? { id: next.sceneId }
          : undefined,
      );
      setDestinationSetup(undefined);
      setKeyboardMove(undefined);
      setDragPreview(undefined);
    }
    setNotice(unavailable ? { text: "This scene is unavailable." } : undefined);
    if (action !== "temporary") recordRoute(next, action, traversal?.index);
  }
  function changed() {
    w?.actorHandoff.reconcile(w);
    const id = entry.current?.route.sceneId;
    if (w?.desk === "world" && id !== undefined && !w.documents.has(id))
      recordRoute({ desk: "world", sceneId: w.selected }, "replace");
    draw((n) => n + 1);
  }
  function discardDraft(id: number) {
    w?.detachedBlockouts.delete(id);
    changed();
    setDraftFocus("discarded");
  }
  function edit(t: EditTarget, trigger?: HTMLElement) {
    if (busy) return;
    if (t.kind === "artwork" && w?.documentFor(t.sceneId).hasActorCanvasChanges) {
      setNotice({ text: "Save sprite edits before editing actor properties." });
      return;
    }
    returnFocus.current =
      trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setTarget(t);
  }
  function close(saved = false) {
    setLinkPreview(undefined);
    if (!saved && target?.newEntranceIn && destinationSetup?.sceneId === target.newEntranceIn)
      setDestinationSetup({ ...destinationSetup, resumable: true });
    if (saved && target?.newEntranceIn) {
      setDestinationSetup(undefined);
      if (w?.selected !== target.sceneId) {
        select(target.sceneId);
        returnFocus.current = null;
      }
    }
    setTarget(undefined);
    if (saved)
      setNotice({
        text: target?.newEntranceIn
          ? "Connection saved"
          : target?.sourceSceneId
            ? "Room saved · link pending"
            : "Changes saved",
        temporary: true,
      });
    if (saved && w && target?.kind === "delete") {
      returnFocus.current = null;
      recordRoute({ desk: "world", sceneId: w.selected }, "replace");
    }
    if (saved && w && target?.kind === "create") {
      setDestinationSetup(
        target.sourceSceneId
          ? { sourceId: target.sourceSceneId, sceneId: target.sceneId }
          : undefined,
      );
      returnFocus.current = undefined;
      w.desk = "world";
      reveal(target.sceneId, !!target.sourceSceneId);
      return;
    }
  }
  const scenes = w?.snapshot.project.scenes ?? [];
  const scene = scenes.find((s) => s.id === w?.selected);
  const scope = scene ? inspectorScope : "world";
  function select(id?: string) {
    if (w) {
      setInspectorScope("scene");
      if (w.worldView.revealed && w.worldView.revealed !== id)
        w.worldView = { ...w.worldView, revealed: "" };
      w.selected = id;
      recordRoute({ desk: "world", sceneId: id }, "replace");
      changed();
    }
  }
  function showSceneMenu(menu: SceneMenuTarget) {
    if (busy || dragPreview) return false;
    finishKeyboardMove(false, false);
    if (w) includeSelection(w, menu.id);
    select(menu.id);
    setSceneMenu(menu);
    return true;
  }
  function runSceneAction(action: SceneAction, id: string, trigger: HTMLButtonElement) {
    if (busy) return;
    if (action === "open") open(id);
    else if (action === "move") beginKeyboardMove(id);
    else edit({ kind: action, sceneId: id }, trigger);
  }
  function beginSpawnPlacement(trigger: HTMLButtonElement | null) {
    if (!w || !play || busy || !editingAvailable || activeStroke.current || !entry.current) return;
    const from = entry.current.route;
    const selected = w.selected;
    // Escape should leave browser history untouched. Only record the new desk if we stay there.
    navigate(w, { desk: "scene", sceneId: play.scene.id, mode: "blockout" }, "temporary");
    // MarkerPlacementGrid owns initial focus, even on a desk change.
    routeFocus.current = undefined;
    setSpawnPlacement({ from, selected, inspectorScope, trigger });
  }
  function finishSpawnPlacement(cancel = false) {
    if (cancel && w && spawnPlacement) {
      const { from, trigger } = spawnPlacement;
      navigate(w, from, "replace");
      w.selected = spawnPlacement.selected;
      setInspectorScope(spawnPlacement.inspectorScope);
      routeFocus.current = { desk: from.desk, trigger };
    } else if (w?.desk === "scene" && w.selected) {
      w.sceneModes.set(w.selected, "blockout");
      recordRoute({ desk: "scene", sceneId: w.selected, mode: "blockout" }, "push");
    }
    setSpawnPlacement(undefined);
  }
  function open(id: string, requestedMode?: SceneMode) {
    if (w && !busy && !activeStroke.current) {
      navigate(w, { desk: "scene", sceneId: id, mode: requestedMode ?? w.sceneMode(id) }, "push");
      changed();
    }
  }
  function back() {
    if (w && !savingScene && !activeStroke.current && !suspended?.dialogs.length) {
      setTarget(undefined);
      returnFocus.current = undefined;
      navigate(w, { desk: "world", sceneId: w.selected }, "push");
      changed();
    }
  }
  function refresh(next: Snapshot) {
    if (!w) return;
    const actorDocument = target?.kind === "artwork" ? w.documents.get(target.sceneId) : undefined;
    w.refreshSceneSnapshot(next);
    if (actorDocument && w.documents.get(actorDocument.scene.id) !== actorDocument) {
      close();
      if (actorDocument.hasUnresolvedEdits) setDraftFocus("detached");
    }
    changed();
  }
  function receiveExternal(next: Snapshot) {
    if (!w || next.project.id !== w.snapshot.project.id) return;
    if (next.revision === w.snapshot.revision) {
      setExternal(undefined);
      return;
    }
    if (next.actorReceipts?.[0]?.revision !== next.revision) {
      setExternalSave({
        revision: next.revision,
        baseRevision: w.snapshot.revision,
        changes: describeExternalWorld(w, next, draftPositionsForReview),
      });
    }
    if (w.desk !== "world") {
      setExternal(undefined);
      refresh(next);
      return;
    }
    if (
      hasDraft ||
      draftPositionsForReview.size ||
      reviewExternal ||
      target ||
      workbench.current?.querySelector("dialog[open]")
    ) {
      const baseRevision = w.snapshot.revision;
      setExternal((current) =>
        current?.snapshot.revision === next.revision && current.baseRevision === baseRevision
          ? current
          : { snapshot: next, baseRevision },
      );
    } else {
      setExternal(undefined);
      refresh(next);
    }
  }

  const worldWatch = useEffectEvent(() => {
    if (w?.desk !== "world" || loading || busy || play || document.documentElement.inert) return;
    return {
      workspace: w,
      revision: w.snapshot.revision,
      since: externalRevision ?? w.snapshot.revision,
    };
  });
  const receiveWorldWatch = useEffectEvent((snapshot: Snapshot) => receiveExternal(snapshot));
  useEffect(() => {
    if (!w) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const before = worldWatch();
        if (!before) return;
        const snapshot = await readProjectSnapshot(before.since, controller.signal);
        const after = worldWatch();
        if (
          controller.signal.aborted ||
          before.workspace !== after?.workspace ||
          before.revision !== after.revision ||
          before.since !== after.since
        )
          return;
        if (snapshot) receiveWorldWatch(snapshot);
      } catch {
        // An incomplete or temporarily unavailable manifest can be read on the next poll.
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(poll, 750);
      }
    }
    timer = window.setTimeout(poll, 750);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [w]);

  function resolveExternal(keepPositions: boolean) {
    if (!w || !external || !externalRevision) return;
    const conflicts = new Set(
      externalChanges
        .filter(({ overlaps }) => overlaps.includes("map position"))
        .map(({ sceneId }) => sceneId),
    );
    refresh(external);
    for (const [id, point] of draftPositionsForReview) {
      const doc = w.documents.get(id);
      if (doc)
        w.positions.set(
          id,
          keepPositions || !conflicts.has(id) ? point : { ...doc.baseline.world },
        );
    }
    setKeyboardMove(undefined);
    setDragPreview(undefined);
    setExternal(undefined);
  }

  async function moveScene(id: string, point: Point) {
    if (!w || busy || target) return;
    const previous = w.snapshot.project.scenes.find((scene) => scene.id === id)?.world;
    if (!previous) return;
    if (samePosition(previous, point)) {
      w.positions.set(id, point);
      changed();
      return;
    }
    if (externalRevision) {
      w.positions.set(id, point);
      changed();
      return;
    }
    setPendingMove({ id, point });
    setMoveFailure(undefined);
    setNotice(undefined);
    try {
      await saveWorldEdit(w, id, { action: "position", world: point });
      setNotice({ text: "Scene position saved", temporary: true });
    } catch (err) {
      try {
        const latest = await readProjectSnapshot();
        if (!latest) throw Error("The project is unavailable.");
        const saved = latest.project.scenes.find((scene) => scene.id === id)?.world;
        const landed = saved && samePosition(saved, point);
        if (latest.revision !== w.snapshot.revision && !landed) {
          w.positions.set(id, point);
          setExternal({ snapshot: latest, baseRevision: w.snapshot.revision });
          return;
        }
        if (err instanceof RevisionConflict && !landed) {
          w.positions.set(id, point);
          setMoveFailure({ revision: w.snapshot.revision, message: (err as Error).message });
          return;
        }
        refresh(latest);
        if (landed) setNotice({ text: "Scene position saved", temporary: true });
        else
          setMoveFailure({
            revision: latest.revision,
            message: "Could not save the scene position. Showing the latest saved position.",
          });
      } catch {
        setMoveFailure({
          revision: w.snapshot.revision,
          message: "Could not confirm the scene position. Reopen the project to check it.",
        });
      }
    } finally {
      setPendingMove(undefined);
    }
  }
  function createScene(trigger: HTMLElement, sourceSceneId?: string, world?: Point) {
    edit(
      { kind: "create", sceneId: `scene-${crypto.randomUUID()}`, sourceSceneId, world },
      trigger,
    );
  }
  function placementForScene(size: { width: number; height: number }) {
    const viewport = mapArea.current?.querySelector<HTMLElement>(".real-world-map");
    if (!w || !viewport) return;
    return placeSceneCard(
      size,
      w.snapshot.project.scenes.map((scene) => ({
        id: scene.id,
        position: w.positionFor(scene.id),
        size: scene,
      })),
      w.camera,
      { width: viewport.clientWidth, height: viewport.clientHeight },
      target?.sourceSceneId ?? w.selected,
    );
  }
  function editCurrent(kind: EditTarget["kind"], objectId?: string) {
    if (scene) edit({ kind, sceneId: scene.id, objectId });
  }
  function beginKeyboardMove(id: string) {
    if (!w || busy) return;
    setKeyboardMove({ id, point: w.positionFor(id) });
    reveal(id);
  }
  function previewKeyboardMove(point: Point) {
    if (!keyboardMove) return;
    setKeyboardMove({ id: keyboardMove.id, point });
    setRevealScene({ id: keyboardMove.id });
  }
  function finishKeyboardMove(apply: boolean, reveal = true, leavingCard = false) {
    if (!keyboardMove) return;
    setKeyboardMove(undefined);
    if (apply || (leavingCard && externalRevision))
      void moveScene(keyboardMove.id, keyboardMove.point);
    if (reveal) setRevealScene({ id: keyboardMove.id });
  }
  function positionFor(workspace: Workspace, id: string) {
    if (keyboardMove?.id === id) return keyboardMove.point;
    if (dragPreview?.id === id) return dragPreview.point;
    if (pendingMove?.id === id) return pendingMove.point;
    return workspace.positionFor(id);
  }
  const inScene = w?.desk === "scene";
  useLayoutEffect(() => {
    const requested = routeFocus.current;
    if (!requested) return;
    routeFocus.current = undefined;
    const inWorld = requested.desk === "world";
    let destination: HTMLElement | null | undefined = inWorld
      ? mapArea.current?.querySelector<HTMLButtonElement>('.map-card[aria-pressed="true"]')
      : requested.draft && editingAvailable
        ? workbench.current?.querySelector<HTMLElement>('.scene-mode-tabs [aria-selected="true"]')
        : sceneHeading.current;
    if (!inWorld && requested.canvas && editingAvailable)
      destination = workbench.current?.querySelector(".blockout-plane canvas");
    if (inWorld && requested.draft && positionAction.current) destination = positionAction.current;
    if (requested.projectOpened && !destination)
      destination =
        mapArea.current?.querySelector<HTMLButtonElement>(".world-first-scene") ??
        workbench.current?.querySelector<HTMLElement>(".project-name");
    // Browser toolbar clicks produce no pointer event in the document.
    if (requested.keyboard !== undefined) setKeyboardFocus(requested.keyboard);
    const options = { preventScroll: inWorld, focusVisible: requested.keyboard };
    (requested.trigger?.isConnected ? requested.trigger : destination)?.focus(options);
  });
  useLayoutEffect(() => {
    if (!inScene) {
      if (suspended) setSuspended(undefined);
      return;
    }
    if (!editingAvailable) {
      if (suspended) {
        const root = workbench.current;
        if (!root || !suspended.dialogs.length) return;
        // A pending save can finish and unmount its form while the desk is narrow.
        const prune = () => {
          const dialogs = suspended.dialogs.filter((dialog) => dialog.isConnected);
          if (dialogs.length !== suspended.dialogs.length) setSuspended({ ...suspended, dialogs });
        };
        const observer = new MutationObserver(prune);
        observer.observe(root, { childList: true, subtree: true });
        prune();
        return () => observer.disconnect();
      }
      // Suspend scene forms only. Project switching and Live recovery must
      // remain available at any width, with their modal protection intact.
      const dialogs = Array.from(
        workbench.current?.querySelectorAll<HTMLDialogElement>(
          "dialog[open]:not(.project-switch-dialog, [data-live-recovery])",
        ) ?? [],
      );
      const focus = suspendToolbarPopover(workbench.current) ?? document.activeElement;
      setSuspended({ dialogs, focus: focus instanceof HTMLElement ? focus : null });
      for (const dialog of dialogs.slice().reverse()) dialog.close();
      sceneHeading.current?.focus({ preventScroll: true });
      return;
    }
    if (!suspended) return;
    setSuspended(undefined);
    for (const dialog of suspended.dialogs) if (dialog.isConnected) dialog.showModal();
    const focus = suspended.focus;
    (focus?.isConnected && focus !== document.body ? focus : sceneHeading.current)?.focus({
      preventScroll: true,
    });
    if (document.activeElement === document.body)
      sceneHeading.current?.focus({ preventScroll: true });
  }, [editingAvailable, inScene, suspended]);
  // The recovery heading can move between desks while the saving sidebar is still inert.
  useLayoutEffect(() => {
    if (!draftFocus || busy || target) return;
    const heading = inScene && !editingAvailable ? sceneHeading.current : draftHeading.current;
    (heading ?? sceneHeading.current ?? mapArea.current?.querySelector("h2"))?.focus({
      preventScroll: draftFocus === "discarded",
    });
    setDraftFocus(undefined);
  }, [busy, draftFocus, editingAvailable, inScene, target]);
  const roomLabel = useMemo(() => connectionRoomLabels(scenes), [scenes]);
  const destinations = scenes.filter((other) => other.id !== scene?.id);
  const exitAvailable = destinations.some((other) => other.entrances.length);
  const connectionSource =
    destinationSetup?.sceneId === scene?.id &&
    !scenes
      .find((s) => s.id === destinationSetup?.sourceId)
      ?.exits.some((e) => e.destination.sceneId === scene?.id)
      ? scenes.find(({ id }) => id === destinationSetup?.sourceId)
      : undefined;
  const connections = w ? sceneConnections(w.snapshot.project) : [];
  const incoming = connections.filter((link) => link.target.id === scene?.id);
  const returnRooms = new Map(incoming.map((link) => [link.source.id, link.source]));
  const linkDestinations = destinations.filter(
    (other) =>
      (destinationSetup?.resumable || other.id !== connectionSource?.id) &&
      (!returnRooms.has(other.id) || other.entrances.length),
  );
  function reveal(id: string, focusEntrance = false) {
    if (w) showSceneInView(w, id);
    select(id);
    setRevealScene({ id, focusEntrance });
  }
  function desktopInteractionPending() {
    return !!document.querySelector(
      "dialog[open], .marker-placement-grid, [data-actor-input-pending]",
    );
  }
  function desktopBlockers(includeDrafts = true) {
    const blockers: string[] = [];
    if (w?.actorHandoff.review) blockers.push("Stage or dismiss the shared actor move first.");
    if (!w) blockers.push("Open the project in the desktop before editing.");
    if (play) blockers.push("Stop the desktop playtest before editing.");
    if (includeDrafts && (hasDraft || w?.layoutDirty))
      blockers.push(
        "The desktop has unsaved changes. Save or resolve the local draft before editing.",
      );
    if (switchUnavailable || activeStroke.current || desktopInteractionPending())
      blockers.push(
        "The desktop has an edit in progress or unsaved changes. Finish the edit or close its dialog.",
      );
    return blockers;
  }

  function desktopState(includeDrafts = true) {
    const actorSelection = w?.actorHandoff.current(w);
    return {
      actorSelection,
      actorReviewId: actorSelection ? w?.actorHandoff.review?.id : undefined,
      desk: w?.desk ?? "picker",
      sceneId: w?.selected,
      mode: w?.desk === "scene" ? mode : (w?.desk ?? "picker"),
      projectId: w?.snapshot.project.id ?? "",
      revision: w?.snapshot.revision ?? "",
      dirty: !!(hasDraft || w?.layoutDirty || (externalRevision && draftPositionsForReview.size)),
      externalRevision,
      externalChanges: externalRevision ? externalChanges : undefined,
      dirtySceneIds: [...dirtySceneIds],
      playtest: !!play,
      playtestSceneId: play?.scene.id,
      playtestBlockoutOnly: play && blockoutOnly,
      blockers: desktopBlockers(includeDrafts),
    };
  }

  function runDesktopCommand(command: DesktopCommand) {
    if (command.action === "status") return;
    if (!w) throw Error("Open a project in the desktop first.");
    if (command.action === "stop") {
      setPlay(undefined);
      return;
    }
    if (command.action === "capture") {
      if (document.querySelector("dialog[open]"))
        throw Error("Close the desktop dialog to capture the canvas.");
      return;
    }
    if (command.action === "review-world-changes") {
      if (w.desk !== "world" || !externalRevision || command.externalRevision !== externalRevision)
        throw Error("The external changes have moved on. Inspect desktop_session again.");
      if (busy || dragPreview || play || workbench.current?.querySelector("dialog[open]"))
        throw Error("Finish the desktop interaction before resolving external changes.");
      resolveExternal(command.keepPositions === true);
      return;
    }
    if (command.action === "review-actor-move") {
      const move = command.actorMove;
      if (!move) throw Error("Missing actor move.");
      if (!editingAvailable || document.hidden)
        throw Error("Show the Sprites desk in a wide desktop window before reviewing actors.");
      if (proposal && !proposal.stale) throw Error("Accept or dismiss the Live proposal first.");
      if (play || switchUnavailable || activeStroke.current || desktopInteractionPending())
        throw Error("Finish the desktop interaction before reviewing actors.");
      if (move.action === "stage" && !actorMoveVisible(move.reviewId))
        throw Error("Show the actor suggestion in the inspector before staging.");
      w.actorHandoff.run(w, move);
      changed();
      return;
    }
    // Starting a playtest snapshots working data and leaves drafts in their documents.
    const blocker = desktopBlockers(command.action !== "start")[0];
    if (blocker) throw Error(blocker);
    if (proposal && !proposal.stale) throw Error("Accept or dismiss the desktop proposal first.");
    if (command.sceneId && !w.documents.has(command.sceneId))
      throw Error(`Unknown scene ID "${command.sceneId}".`);
    if (command.action === "move-artwork-and-terrain") {
      const { move, sceneId } = command;
      if (!move || !sceneId || !editingAvailable)
        throw Error("Open a scene in a wide desktop window to move artwork and terrain.");
      if (move.baseRevision !== w.snapshot.revision) throw Error("The desktop revision changed.");
      const destination = { x: move.area.x + move.offset.x, y: move.area.y + move.offset.y };
      if (w.moveSceneArea(sceneId, move.layerId, move.area, destination, true)) {
        w.tileLayerSelections.set(sceneId, move.layerId);
        if (w.desk !== "scene" || w.selected !== sceneId || mode !== "tileLayers")
          navigate(w, { desk: "scene", sceneId, mode: "tileLayers" }, "push");
        changed();
      }
      return;
    }
    if (command.action === "start") {
      if (!editingAvailable && w.desk === "scene")
        throw Error("Widen the desktop window to start a scene playtest.");
      const project = w.snapshot.project;
      const requested = command.sceneId ?? (w.desk === "scene" ? w.selected : undefined);
      const id = requested ?? startingScene(project)?.id;
      if (!id) throw Error("Create a scene before starting a playtest.");
      const scene = w.documentFor(id).scene;
      const entrance =
        command.entranceId ?? (requested ? undefined : project.settings?.start?.entranceId);
      if (entrance && !scene.entrances.some(({ id }) => id === entrance))
        throw Error(`Unknown entrance ID "${entrance}" in ${scene.name}.`);
      const snapshot = capturePlaytest(
        scene,
        (id) => w.documentFor(id).scene,
        entrance,
        project.settings,
      );
      startPlaytest(snapshot);
      setPlay(snapshot, command.blockoutOnly);
    } else {
      if (command.action === "scene") {
        if (!command.sceneId) throw Error("Provide a scene ID.");
        navigate(
          w,
          {
            desk: "scene",
            sceneId: command.sceneId,
            mode: command.mode ?? w.sceneMode(command.sceneId),
          },
          "push",
        );
      } else {
        const target = w.snapshot.project.scenes.find(({ id }) => id === command.sceneId);
        if (target && !matchesView(target, w.worldView))
          w.worldView = { ...w.worldView, region: "", floor: "" };
        navigate(w, { desk: "world", sceneId: command.sceneId }, "push");
        if (target) routeFocus.current = { desk: "world" };
      }
      changed();
    }
  }
  const workspaceClass = w
    ? inScene
      ? " project-workspace scene-workspace"
      : " project-workspace world-workspace"
    : "";
  return (
    <div className={`workbench editor-theme real-world${workspaceClass}`} ref={workbench}>
      {w && (
        <header className="app-header">
          <div className="brand">
            <img src="/cartquilt-32.png" alt="" />
            cartquilt<span>WORKBENCH</span>
          </div>
          <strong className="project-name" tabIndex={-1}>
            {w.snapshot.project.name}
          </strong>
          <div className="project-save-statuses">
            <SaveStatus
              scope="World"
              name={
                !inScene && draftCount
                  ? `World · ${draftCount} draft${draftCount === 1 ? "" : "s"}`
                  : undefined
              }
              state={
                pendingMove
                  ? "Saving…"
                  : externalRevision
                    ? "External changes"
                    : hasDraft || w.layoutDirty
                      ? "Unsaved changes"
                      : moveError
                        ? "Save failed"
                        : "Saved"
              }
              detail={
                pendingMove
                  ? "Saving scene position…"
                  : inScene && draftCount && !externalRevision
                    ? `${draftCount} draft${draftCount === 1 ? "" : "s"}`
                    : undefined
              }
            />
            {inScene && <div className="scene-save-status-host" ref={setSaveStatusHost} />}
            <ActorReceipts
              workspace={w}
              external={externalSave}
              disabled={switchUnavailable || !!externalRevision || !!proposal || !!play}
              refresh={refresh}
            />
          </div>
          {!inDesktop() && (
            <ActionButton
              variant="plain"
              className="project-switch"
              type="button"
              aria-haspopup="dialog"
              disabled={switchUnavailable}
              onClick={(event) => switchProject(event.currentTarget)}
            >
              Switch project
            </ActionButton>
          )}
        </header>
      )}
      {inDesktop() && (
        <LiveProject
          workspace={w}
          loading={loading}
          desktopState={desktopState}
          runCommand={runDesktopCommand}
          captureView={JSON.stringify([
            w?.snapshot.project.id,
            w?.snapshot.revision,
            w?.desk,
            w?.selected,
            mode,
            hasDraft,
            [...dirtySceneIds],
            proposal?.id,
            proposal?.stale,
            !!play,
            editingAvailable,
          ])}
          canSwitch={(independent = false) =>
            !play &&
            (independent || !hasDraft) &&
            !w?.layoutDirty &&
            !switchUnavailable &&
            !activeStroke.current &&
            !desktopInteractionPending() &&
            !document.querySelector(".world-picker form[aria-busy=true], .world-picker input")
          }
          canRefresh={() =>
            !w?.actorHandoff.review &&
            !busy &&
            !dragPreview &&
            !keyboardMove &&
            !suspended?.dialogs.length &&
            !activeStroke.current &&
            !desktopInteractionPending()
          }
          acknowledged={setAcknowledged}
          showProposal={(p, restore, replacing) => {
            setProposal(p);
            if (!w) return;
            const from = reviewReturn.current;
            if (!p) {
              if (!from) return;
              // A later navigation belongs to the creator. A remote decision
              // must not unmount an active tool or take that route back.
              if (from.previewRoute !== entry.current?.route) {
                reviewReturn.current = undefined;
                return;
              }
              if (
                (restore || replacing) &&
                from.previewScene &&
                from.previousMode &&
                w.documents.has(from.previewScene)
              )
                w.sceneModes.set(from.previewScene, from.previousMode);
              if (replacing) return;
              if (restore) {
                navigate(w, from.route, "replace");
                Object.assign(w.camera, from.camera);
                setInspectorScope(from.scope);
                routeFocus.current = {
                  desk: w.desk,
                  trigger: from.trigger,
                  canvas: from.trigger instanceof HTMLCanvasElement,
                };
              }
              reviewReturn.current = undefined;
              changed();
              return;
            }
            if (p.kind === "Tileset") return;
            if (entry.current && !reviewReturn.current) {
              reviewReturn.current = {
                route: entry.current.route,
                trigger:
                  document.activeElement instanceof HTMLElement &&
                  document.activeElement !== document.body
                    ? document.activeElement
                    : null,
                camera: { ...w.camera },
                scope: inspectorScope,
              };
            }
            if (p.kind === "Connection") {
              navigate(w, { desk: "world", sceneId: p.candidate.sourceSceneId }, "replace");
            } else {
              const sceneId = p.candidate.sceneId;
              const previewMode = p.kind === "Terrain" ? "tileLayers" : "blockout";
              if (reviewReturn.current) {
                reviewReturn.current.previewScene = sceneId;
                reviewReturn.current.previousMode = w.sceneMode(sceneId);
              }
              navigate(w, { desk: "scene", sceneId, mode: previewMode }, "replace");
            }
            if (reviewReturn.current) reviewReturn.current.previewRoute = entry.current?.route;
            changed();
          }}
          refresh={receiveExternal}
        />
      )}
      {!w ? (
        <ProjectPicker
          error={error}
          initialOpening={loading ? (opening.handoff ?? opening) : undefined}
        />
      ) : (
        <>
          <ToastRegion windowCorner>
            {proposal?.kind === "Tileset" &&
              !proposal.stale &&
              proposal.revision === w.snapshot.revision && (
                <section
                  className="world-draft-notice"
                  data-live-tileset={proposal.id}
                  aria-label="Tileset update preview"
                >
                  <strong>Update {proposal.candidate.packName} from PNG</strong>
                  <TilesetChanges review={proposal.candidate} />
                  <span>Accept or dismiss the preview in chat.</span>
                </section>
              )}
          </ToastRegion>
          {!inScene &&
            proposal?.kind === "Connection" &&
            !proposal.stale &&
            proposal.revision === w.snapshot.revision && (
              <ProposalReview
                key={proposal.id}
                proposal={proposal}
                scope={`${proposal.candidate.returnRoute ? "Paired connection" : "Connection"} · ${proposal.candidate.sourceSceneId} → ${proposal.candidate.destinationSceneId}`}
                disabled={acknowledged !== proposal.id}
                compare={compareLink === proposal.id}
                toggle={() => setCompareLink(compareLink === proposal.id ? undefined : proposal.id)}
              />
            )}
          {!inScene && reviewExternal && externalRevision && (
            <ExternalWorldReview
              changes={externalChanges}
              dismiss={() => setReviewExternal(false)}
              resolve={resolveExternal}
            />
          )}
          <main className={inScene ? "world-layout scene-layout" : "world-layout world-desk"}>
            {!inScene && (
              <aside className="world-sidebar" inert={busy}>
                <div className="world-panel-heading">
                  <h2>Scenes</h2>
                  <span aria-hidden="true">{scenes.length}</span>
                </div>
                <AddActionButton
                  className="world-add"
                  onClick={(event) => createScene(event.currentTarget)}
                >
                  New scene
                </AddActionButton>
                <CommandSearch
                  label="Scenes"
                  searchable={scenes.length > shortRoomList}
                  current={scene?.id}
                  icon={<Grid2X2 size={14} aria-hidden="true" />}
                  itemProps={(id) => ({
                    className: "world-list-item",
                    ...sceneMenuTrigger(id, showSceneMenu, nativeMenuReady),
                  })}
                  matches={(query) => {
                    const results = searchRooms(scenes, query);
                    if (!view.region && !view.floor) return results;
                    const visible = new Set(
                      scenes.filter((s) => matchesView(s, view)).map((s) => s.id),
                    );
                    return results.flatMap((item) => {
                      if (visible.has(item.id)) return [item];
                      return query.trim() || view.revealed === item.id
                        ? [{ ...item, hint: "Outside filters" }]
                        : [];
                    });
                  }}
                  select={(id) => {
                    includeSelection(w, id);
                    select(id);
                    if (scenes.length > shortRoomList) setRevealScene({ id });
                  }}
                  open={open}
                />
                {w.detachedBlockouts.size > 0 && (
                  <DetachedBlockouts workspace={w} discard={discardDraft} heading={draftHeading} />
                )}
              </aside>
            )}
            <section className="world-center">
              <div className="world-map-holder" ref={mapArea} hidden={w.desk !== "world"}>
                <WorldMap
                  proposal={
                    linkPreview ??
                    (proposal?.kind === "Connection" &&
                    compareLink !== proposal.id &&
                    proposal.revision === w.snapshot.revision &&
                    !proposal.stale
                      ? proposal
                      : undefined)
                  }
                  busy={busy}
                  play={!inScene ? playSession : undefined}
                  setPlay={setPlay}
                  openHandoff={openHandoff}
                  changed={changed}
                  view={view}
                  w={w}
                  dirtySceneIds={dirtySceneIds}
                  open={open}
                  select={select}
                  showSceneMenu={showSceneMenu}
                  revealScene={revealScene?.id}
                  onRevealed={(card) => {
                    if (revealScene?.focusEntrance) {
                      requestAnimationFrame(() => (guidedEntrance.current ?? card)?.focus());
                    } else {
                      card?.focus({ preventScroll: true });
                    }
                    setRevealScene(undefined);
                  }}
                  savingPosition={!!pendingMove}
                  positionFor={(id) => positionFor(w, id)}
                  previewMove={setDragPreview}
                  move={moveScene}
                  keyboardMove={keyboardMove}
                  previewKeyboardMove={previewKeyboardMove}
                  finishKeyboardMove={finishKeyboardMove}
                  createScene={(trigger, world) => createScene(trigger, undefined, world)}
                />
                <ToastRegion>
                  <div role="status" aria-atomic="true">
                    {pendingMove ? "Saving scene position…" : notice?.text}
                  </div>

                  {externalRevision && (
                    <div className="world-external-action">
                      <ActionButton
                        type="button"
                        aria-haspopup="dialog"
                        ref={positionAction}
                        disabled={busy || !!dragPreview}
                        onClick={() => setReviewExternal(true)}
                      >
                        Review external changes
                      </ActionButton>
                    </div>
                  )}
                  {!externalRevision &&
                    [...positionDrafts].map(([id, point]) => (
                      <div className="world-external-action" key={id}>
                        <ActionButton
                          type="button"
                          disabled={busy}
                          ref={w.selected === id ? positionAction : undefined}
                          onClick={() => void moveScene(id, point)}
                        >
                          Save position for {w.documentFor(id).scene.name}
                        </ActionButton>
                      </div>
                    ))}
                  {moveError && <div role="alert">{moveError}</div>}
                </ToastRegion>
              </div>
              {scene && w.desk === "scene" && (
                <SceneDesk
                  key={`${scene.id}/${scene.width}/${scene.height}`}
                  workspace={w}
                  playSession={playSession}
                  finishSpawnPlacement={spawnPlacement ? finishSpawnPlacement : undefined}
                  setPlaySnapshot={setPlay}
                  openPlaytestRoutes={(trigger) => openHandoff("routes", trigger)}
                  sceneId={scene.id}
                  target={mode}
                  proposal={
                    canvasProposal?.candidate.sceneId === scene.id &&
                    canvasProposal.revision === w.snapshot.revision &&
                    mode === (canvasProposal.kind === "Terrain" ? "tileLayers" : "blockout")
                      ? canvasProposal
                      : undefined
                  }
                  acknowledged={acknowledged}
                  activeStroke={activeStroke}
                  setTarget={(mode) => {
                    navigate(w, { desk: "scene", sceneId: scene.id, mode }, "push");
                    changed();
                  }}
                  heading={editingAvailable ? sceneHeading : undefined}
                  editingAvailable={editingAvailable}
                  back={back}
                  saving={savingScene}
                  setSaving={setSavingScene}
                  saveStatusHost={saveStatusHost}
                  changed={changed}
                  editObject={(kind, objectId, trigger) =>
                    edit({ kind, objectId, sceneId: scene.id }, trigger)
                  }
                  openScene={open}
                  renameScene={(trigger) => edit({ kind: "rename", sceneId: scene.id }, trigger)}
                  detachedDrafts={
                    w.detachedBlockouts.size > 0 && (
                      <DetachedBlockouts
                        workspace={w}
                        discard={discardDraft}
                        heading={draftHeading}
                      />
                    )
                  }
                  onDraftDetached={() => {
                    changed();
                    setDraftFocus("detached");
                  }}
                />
              )}
              {scene && inScene && !editingAvailable && (
                <section className="scene-width-gate">
                  <div className="scene-width-header">
                    <TooltipButton
                      label="World map"
                      onClick={back}
                      disabled={savingScene || !!suspended?.dialogs.length}
                    >
                      <ArrowLeft size={16} aria-hidden="true" />
                    </TooltipButton>
                    <h2 ref={sceneHeading} tabIndex={-1} aria-describedby="scene-width-message">
                      {scene.name}
                    </h2>
                  </div>
                  <p id="scene-width-message">
                    Scene editing needs a wider window. Rotate your tablet or widen this window.
                  </p>
                  {!!suspended?.dialogs.length && (
                    <p>Widen the window to finish the open dialog before returning to World.</p>
                  )}
                </section>
              )}
            </section>
            {!inScene && (
              <aside className="world-inspector" aria-label="World inspector" inert={busy}>
                <SegmentedChoice
                  label="Inspector scope"
                  value={scope}
                  options={[
                    { value: "world", label: "World overview" },
                    { value: "scene", label: "Scene details", disabled: !scene },
                  ]}
                  onChange={setInspectorScope}
                />
                <div hidden={scope !== "world"}>
                  <WorldControls
                    workspace={w}
                    view={view}
                    setView={setView}
                    inspect={(id, entranceId) => {
                      reveal(id);
                      if (entranceId) {
                        edit({ kind: "entrance", sceneId: id, objectId: entranceId });
                        returnFocus.current = null;
                      }
                    }}
                  >
                    <Disclosure label="World connections">
                      {connections.length === 0 && <p>No world connections yet.</p>}
                      {connections.map((link) => (
                        <ActionButton
                          variant="plain"
                          type="button"
                          key={`${link.source.id}/${link.exit.id}`}
                          className="world-list-item"
                          onClick={() => {
                            open(link.source.id, "blockout");
                            edit({ kind: "exit", sceneId: link.source.id, objectId: link.exit.id });
                          }}
                        >
                          {connectionLabel(link)}
                        </ActionButton>
                      ))}
                    </Disclosure>
                  </WorldControls>
                </div>
                {scene && scope === "scene" && (
                  <>
                    <section className="world-scene-header" aria-labelledby="inspected-scene-name">
                      <div className="world-scene-title">
                        <h2
                          id="inspected-scene-name"
                          ref={inspectorHeading}
                          tabIndex={-1}
                          title={scene.name}
                        >
                          {scene.name}
                        </h2>
                        <div className="world-title-actions">
                          <ActionButton
                            variant="primary"
                            type="button"
                            compact
                            aria-label="Open scene"
                            onClick={() => open(scene.id)}
                            trailing={<ChevronRight size={14} aria-hidden="true" />}
                          >
                            Open
                          </ActionButton>
                          <DisclosureSurface
                            summary={
                              <>
                                <Ellipsis size={16} aria-hidden="true" />
                              </>
                            }
                            summaryProps={{
                              className: "ui-menu-summary",
                              "aria-label": "Scene actions",
                              title: "Scene actions",
                            }}
                            className="world-title-menu"
                            key={scene.id}
                            onKeyDown={(event) => {
                              if (event.key !== "Escape" || !event.currentTarget.open) return;
                              event.preventDefault();
                              event.currentTarget.open = false;
                              event.currentTarget.querySelector("summary")?.focus();
                            }}
                          >
                            <div className="ui-menu">
                              <SceneActionItems
                                choose={(action, button) => {
                                  if (action === "move")
                                    button.closest("details")?.removeAttribute("open");
                                  runSceneAction(action, scene.id, button);
                                }}
                              />
                            </div>
                          </DisclosureSurface>
                        </div>
                      </div>
                      <dl className="world-scene-meta">
                        <div>
                          <dt>Scene type</dt>
                          <dd>{sceneTypes[w.documentFor(scene.id).scene.blockout.profile]}</dd>
                        </div>
                        <div>
                          <dt>Size</dt>
                          <dd>
                            {scene.width} × {scene.height} tiles
                          </dd>
                        </div>
                      </dl>
                      <SettingsAction
                        key={scene.id}
                        workspace={w}
                        scene={scene}
                        changed={changed}
                      />
                    </section>
                    <section className="world-connections" aria-label="Scene connections">
                      <InspectorHeading label="Connections" />
                      <section className="world-connection-group" aria-label="Entrances">
                        <div className="world-group-heading ui-add-tools">
                          <h4>
                            <ArrowDownLeft size={14} aria-hidden="true" /> Entrances
                          </h4>
                          <TooltipButton
                            onClick={() => editCurrent("entrance")}
                            label="Add entrance"
                          >
                            <Plus size={15} aria-hidden="true" />
                          </TooltipButton>
                        </div>
                        {connectionSource && (
                          <>
                            <p role="status">Room saved · link pending</p>
                            <p>From {roomLabel(connectionSource)}</p>
                            <AddActionButton
                              variant="primary"
                              type="button"
                              ref={guidedEntrance}
                              className="world-destination-action"
                              onClick={(event) =>
                                edit(
                                  {
                                    kind: "exit",
                                    sceneId: connectionSource.id,
                                    newEntranceIn: scene.id,
                                  },
                                  event.currentTarget,
                                )
                              }
                            >
                              Resume · Connect rooms
                            </AddActionButton>
                          </>
                        )}
                        {scene.entrances.map((entrance) => (
                          <ConnectionEntry
                            key={entrance.id}
                            name={entrance.name}
                            position={entrance}
                            direction="incoming"
                            routes={incoming
                              .filter((link) => link.entrance.id === entrance.id)
                              .map((link) => ({
                                id: `${link.source.id}/${link.exit.id}`,
                                sceneId: link.source.id,
                                label: `From ${link.source.name} · ${link.exit.name}`,
                              }))}
                            edit={() => editCurrent("entrance", entrance.id)}
                            reveal={reveal}
                          />
                        ))}
                        {scene.entrances.length === 0 && !connectionSource && (
                          <p>No entrances yet</p>
                        )}
                      </section>
                      <section
                        className="world-connection-group"
                        aria-label="Exits"
                        hidden={
                          !!connectionSource &&
                          !destinationSetup?.resumable &&
                          scene.exits.length === 0
                        }
                      >
                        <div className="world-group-heading ui-add-tools">
                          <h4>
                            <ArrowUpRight size={14} aria-hidden="true" /> Exits
                          </h4>
                          {exitAvailable && (
                            <TooltipButton onClick={() => editCurrent("exit")} label="Add exit">
                              <Plus size={15} aria-hidden="true" />
                            </TooltipButton>
                          )}
                        </div>
                        {connections
                          .filter((link) => link.source.id === scene.id)
                          .map((link) => (
                            <ConnectionEntry
                              key={link.exit.id}
                              name={link.exit.name}
                              position={link.exit}
                              direction="outgoing"
                              routes={[
                                {
                                  id: link.exit.id,
                                  sceneId: link.target.id,
                                  label: `${link.target.name} · ${link.entrance.name}`,
                                  accessibleName: `Go to ${link.target.name} · ${link.entrance.name}`,
                                },
                              ]}
                              edit={() => editCurrent("exit", link.exit.id)}
                              reveal={reveal}
                            />
                          ))}
                        {destinations.length === 0 && (
                          <AddActionButton
                            variant="plain"
                            type="button"
                            className="world-destination-action"
                            onClick={(event) => createScene(event.currentTarget, scene.id)}
                          >
                            Create destination scene…
                          </AddActionButton>
                        )}
                        {[...returnRooms.values()].map((source) => (
                          <ActionButton
                            variant="plain"
                            icon={<ArrowRight size={14} aria-hidden="true" />}
                            key={source.id}
                            type="button"
                            className="world-destination-action"
                            onClick={(event) => {
                              const entrance = source.entrances[0];
                              edit(
                                entrance
                                  ? {
                                      kind: "exit",
                                      sceneId: scene.id,
                                      destination: { sceneId: source.id, entranceId: entrance.id },
                                    }
                                  : { kind: "exit", sceneId: scene.id, newEntranceIn: source.id },
                                event.currentTarget,
                              );
                            }}
                          >
                            Set up return to {source.name}…
                          </ActionButton>
                        ))}
                        {linkDestinations.length === 1 && (
                          <AddActionButton
                            variant="plain"
                            type="button"
                            className="world-destination-action"
                            onClick={(event) =>
                              edit(
                                {
                                  kind: "exit",
                                  sceneId: scene.id,
                                  newEntranceIn: linkDestinations[0].id,
                                },
                                event.currentTarget,
                              )
                            }
                          >
                            Connect rooms · {roomLabel(linkDestinations[0])}
                          </AddActionButton>
                        )}
                        {linkDestinations.length > 1 && (
                          <DestinationEntranceChoice
                            key={scene.id}
                            rooms={linkDestinations.map((room) => ({
                              id: room.id,
                              name: roomLabel(room) ?? room.name,
                            }))}
                            add={(id, trigger) =>
                              edit({ kind: "exit", sceneId: scene.id, newEntranceIn: id }, trigger)
                            }
                          />
                        )}
                        {scene.exits.length === 0 &&
                          exitAvailable &&
                          linkDestinations.length === 0 &&
                          returnRooms.size === 0 && (
                            <p>Choose a destination entrance with Add exit.</p>
                          )}
                      </section>
                    </section>
                  </>
                )}
              </aside>
            )}
          </main>
          {/* Wait to mount a new Scene dialog until the desk can show it. Keep mounted forms for resize recovery. */}
          {handoff &&
            (handoff === "export"
              ? !inScene
              : (handoff === "routes" || playSession) &&
                (!inScene || handoffMounted || (editingAvailable && !suspended))) && (
              <Suspense
                fallback={
                  <div className="world-handoff-status" role="status">
                    Opening dialog…
                  </div>
                }
              >
                <WorldHandoffDialog
                  mode={handoff}
                  workspace={w}
                  recording={routeRecording}
                  refresh={refresh}
                  onMount={handoff === "export" ? undefined : setHandoffMounted}
                  canOpenRoutes={() =>
                    !!handoffTrigger.current?.isConnected &&
                    !workbench.current?.querySelector("dialog:modal")
                  }
                  onRoutesBlocked={() => setHandoff(undefined)}
                  dismiss={() => {
                    setHandoff(undefined);
                    handoffTrigger.current?.focus({ preventScroll: true });
                  }}
                />
              </Suspense>
            )}
          {!inScene &&
            sceneMenu &&
            !sceneMenu.nativeInvocation &&
            sceneMenu.id === scene?.id &&
            !busy && (
              <SceneContextMenu
                target={sceneMenu}
                close={() => setSceneMenu(undefined)}
                choose={(action) => {
                  setSceneMenu(undefined);
                  runSceneAction(action, sceneMenu.id, sceneMenu.trigger);
                }}
              />
            )}
          {switchingProject && (
            <SwitchProjectDialog
              positionDrafts={positionDrafts}
              openDraft={(sceneId, mode) => {
                const route: EditorRoute =
                  mode === "position"
                    ? { desk: "world", sceneId }
                    : { desk: "scene", sceneId, mode };
                navigate(w, route, "push");
                routeFocus.current = { desk: route.desk, draft: true };
                changed();
              }}
              command={switchingProject === "choose" ? undefined : switchingProject}
              workspace={w}
              close={() => {
                setSwitchingProject(undefined);
                const previous = switchReturnFocus.current;
                const focus =
                  previous?.isConnected && previous !== document.body
                    ? previous
                    : (sceneHeading.current ?? mapArea.current?.querySelector("h2"));
                focus?.focus({ preventScroll: true });
              }}
            />
          )}
          {target && (
            <EditDialog
              key={`${target.kind}/${target.sceneId}`}
              w={w}
              target={target}
              showLink={setLinkPreview}
              close={close}
              refresh={refresh}
              placementForScene={placementForScene}
            />
          )}
        </>
      )}
    </div>
  );
}

const actorWriteLabels = {
  "edit-actor": "actor geometry",
  "remove-actor": "actor removal",
  "place-sprite": "sprite placement",
  "restore-actor": "actor restoration",
};

function DestinationEntranceChoice({
  rooms,
  add,
}: {
  rooms: readonly { id: string; name: string }[];
  add: (id: string, trigger: HTMLElement | undefined) => void;
}) {
  const [destination, setDestination] = useState("");
  const valid = rooms.some(({ id }) => id === destination);
  return (
    <form
      className="world-exit-setup"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        const trigger = (event.nativeEvent as SubmitEvent).submitter;
        add(destination, trigger instanceof HTMLElement ? trigger : undefined);
      }}
    >
      <PopoverChoice
        label="Destination scene"
        menuLabel="Destination scenes"
        items={[{ id: "", name: "Choose a scene" }, ...rooms]}
        value={valid ? destination : ""}
        change={setDestination}
        disabled={false}
      />
      <AddActionButton
        variant="plain"
        type="submit"
        className="world-destination-action"
        disabled={!valid}
      >
        Connect rooms
      </AddActionButton>
    </form>
  );
}

function DetachedBlockouts({
  workspace,
  discard,
  heading,
}: {
  workspace: Workspace;
  discard: (id: number) => void;
  heading: Ref<HTMLHeadingElement>;
}) {
  const [discardId, setDiscardId] = useState<number>();
  const [downloadError, setDownloadError] = useState("");
  async function download(doc: SceneDocument) {
    setDownloadError("");
    try {
      await downloadDraft(workspace.snapshot.project.id, doc);
    } catch (err) {
      setDownloadError(`Could not save the draft. ${(err as Error).message}`);
    }
  }
  const anyArtwork = [...workspace.detachedBlockouts.values()].some(
    (doc) => draftKind(doc) === "scene",
  );
  const draft = discardId === undefined ? undefined : workspace.detachedBlockouts.get(discardId);
  return (
    <section
      className="detached-blockouts"
      aria-label={anyArtwork ? "Detached scene drafts" : "Detached blockout drafts"}
    >
      <h3 ref={heading} tabIndex={-1}>
        Detached drafts
      </h3>
      <p>These scenes were removed or resized on disk.</p>
      {downloadError && <p role="alert">{downloadError}</p>}
      {[...workspace.detachedBlockouts].map(([id, document]) => (
        <div key={id}>
          <strong>{document.scene.name}</strong>
          {document.unconfirmedActorWrites.map((write) => (
            <Disclosure
              label={
                <>
                  Unconfirmed{" "}
                  {write.submissions.at(-1)?.intent === "undo"
                    ? "undo of "
                    : write.submissions.at(-1)?.intent === "redo"
                      ? "redo of "
                      : ""}
                  {actorWriteLabels[write.edit.op]}
                </>
              }
              key={write.historyWriteId}
            >
              <pre>{JSON.stringify(write, null, 2)}</pre>
            </Disclosure>
          ))}
          {document.actorFormDraft && (
            <Disclosure label="Actor form entries">
              <pre>{JSON.stringify(document.actorFormDraft, null, 2)}</pre>
            </Disclosure>
          )}
          <div className="world-actions">
            <ActionButton
              variant="plain"
              type="button"
              onClick={() => download(document)}
              aria-label={`Download ${document.scene.name} ${draftKind(document)} draft`}
            >
              Download
            </ActionButton>
            <ActionButton
              variant="plain"
              type="button"
              aria-haspopup="dialog"
              onClick={(event) => {
                event.currentTarget.focus();
                setDiscardId(id);
              }}
              aria-label={`Discard ${document.scene.name} ${draftKind(document)} draft`}
            >
              Discard
            </ActionButton>
          </div>
        </div>
      ))}
      {discardId !== undefined && draft && (
        <ConfirmationDialog
          title="Discard draft"
          message={`Discard the local ${draftKind(draft)} draft for “${draft.scene.name}”? This cannot be undone.`}
          action="Discard draft"
          close={() => setDiscardId(undefined)}
          confirm={() => discard(discardId)}
        />
      )}
    </section>
  );
}
