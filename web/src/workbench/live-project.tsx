import { blockoutReview } from "../independent-review.js";
import { displayed } from "./proposal-review.js";
import { downloadDraft } from "./draft-download.js";
import { ActionButton, DialogActions, WorkbenchDialog } from "./ui/controls.js";
import { useNativeDialog } from "./ui/use-native-dialog.js";
import { ToastRegion } from "./ui/toast-region.js";
import { useEffect, useRef, useState, useEffectEvent, useLayoutEffect } from "react";
import { projectDestination } from "../project-access.js";
import { projectRoot } from "../editor-route.js";
import { editorWrite } from "../desktop.js";
import type { Blockout } from "../blockout-model.js";
import type { Point, Scene, Snapshot, Workspace } from "../model.js";
import { decodeBlockout } from "../model.js";
import { readProjectSnapshot, type TilesetReview } from "./world-service.js";

import { decodeTerrainPreview, type TerrainLayerPatch } from "../terrain-brush.js";
import type { TileArea } from "../grid-geometry.js";

type ProposalIdentity = { id: string; revision: string; stale?: boolean };
type TerrainWireProposal = ProposalIdentity & {
  kind: "Terrain";
  candidate: {
    sceneId: string;
    layerId: string;
    bounds: TileArea;
    focus: Point;
    requiredImages?: string[];
    changed: true;
    patch: TerrainLayerPatch;
  };
};
type Route = {
  sourceSceneId: string;
  destinationSceneId: string;
  exit: Scene["exits"][number];
  entrance: Scene["entrances"][number];
};
export type Proposal = ProposalIdentity &
  (
    | { kind: "Tileset"; candidate: TilesetReview }
    | {
        kind: "Terrain";
        candidate: {
          sceneId: string;
          layer: Scene["tileLayers"][number];
          saved: Scene;
          bounds: TileArea;
          focus: Point;
          requiredImages: ReadonlySet<string>;
        };
      }
    | { kind: "Blockout"; candidate: { sceneId: string; blockout: Blockout } }
    | {
        kind: "Connection";
        candidate: Route & { returnRoute?: Route };
      }
  );
export type CanvasProposal = Extract<Proposal, { kind: "Blockout" | "Terrain" }>;
export type DesktopState = {
  actorSelection?: import("../actor-handoff.js").ActorSelection;
  actorReviewId?: string;
  projectId: string;
  revision: string;
  desk: string;
  sceneId?: string;
  mode: string;
  dirty: boolean;
  dirtySceneIds: string[];
  externalRevision?: string;
  externalChanges?: import("../world-refresh.js").ExternalWorldChange[];
  playtest: boolean;
  playtestSceneId?: string;
  playtestBlockoutOnly?: boolean;
  blockers: string[];
};
export type DesktopCommand = {
  actorMove?: import("../actor-handoff.js").ActorMove;
  id: string;
  externalRevision?: string;
  keepPositions?: boolean;
  move?: {
    layerId: string;
    area: import("../grid-geometry.js").TileArea;
    offset: import("../model.js").Point;
    baseRevision: string;
  };
  action:
    | "status"
    | "world"
    | "scene"
    | "start"
    | "stop"
    | "capture"
    | "review-actor-move"
    | "move-artwork-and-terrain"
    | "review-world-changes";
  sceneId?: string;
  mode?: import("../editor-route.js").SceneMode;
  entranceId?: string;
  blockoutOnly?: boolean;
};
type Bounds = { x: number; y: number; width: number; height: number; scale: number };

function captureBounds(desk: string): Bounds {
  const view = document.querySelector(desk === "world" ? ".real-world-map" : ".blockout-viewport");
  if (!view?.getClientRects().length || document.hidden)
    throw Error("The desktop canvas is hidden.");
  const rect = view.getBoundingClientRect();
  const x = Math.max(0, rect.left);
  const y = Math.max(0, rect.top);
  return {
    x,
    y,
    width: Math.min(rect.right, window.innerWidth) - x,
    height: Math.min(rect.bottom, window.innerHeight) - y,
    scale: window.devicePixelRatio,
  };
}

// A background webview may suspend animation frames. Leave the poll running
// if the view cannot paint immediately.
function waitForDesktopRender() {
  return new Promise<void>((resolve) => {
    const timeout = window.setTimeout(finish, 100);
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(finish);
    });
    function finish() {
      clearTimeout(timeout);
      cancelAnimationFrame(frame);
      resolve();
    }
  });
}

type Decision = { proposalId: string; decision: "accept" | "dismiss"; revision: string };
type Session = {
  reviewDecision?: Decision;
  version: string;
  url: string;
  openId: string;
  path: string;
  name: string;
  project?: {
    writeId?: string;
    reviewId?: string;
    lastDecision?: Decision;
    change: string;
    proposal?: Exclude<Proposal, { kind: "Terrain" }> | TerrainWireProposal;
  } | null;
  command?: DesktopCommand;
};

type ReloadRecovery = { workspace: Workspace; retry: () => void };

function ReloadProjectDialog({
  retry,
  download,
  saving,
  error,
}: {
  retry: () => void;
  download?: () => void;
  saving: boolean;
  error: string;
}) {
  const focus = useRef<HTMLButtonElement>(null);
  const { dialogProps } = useNativeDialog(retry);
  // Transfer the hold only after showModal has made the workbench inert.
  useLayoutEffect(() => {
    document.documentElement.inert = false;
    focus.current?.focus();
  }, []);
  return (
    <WorkbenchDialog
      {...dialogProps}
      className="world-dialog"
      data-live-recovery=""
      role="alertdialog"
      aria-labelledby="live-reload-title"
      aria-describedby="live-reload-message"
    >
      <h2 id="live-reload-title">Reload the saved project</h2>
      <p className="world-confirmation-message" id="live-reload-message">
        The Live edit finished, but Cartquilt couldn't read the saved project. Check that the
        project is available, then retry to resume editing. Retrying only reads the project.
        {download && " Your unsaved draft is still here."}
      </p>
      {saving && <p role="status">Draft download pending. You can retry the reload now.</p>}
      {error && <p role="alert">{error}</p>}
      <DialogActions>
        {download && (
          <ActionButton
            disabled={saving}
            onClick={() => {
              focus.current?.focus();
              download();
            }}
          >
            Download draft
          </ActionButton>
        )}
        <ActionButton ref={focus} variant="primary" onClick={retry}>
          Retry reload
        </ActionButton>
      </DialogActions>
    </WorkbenchDialog>
  );
}

export function LiveProject({
  workspace,
  loading,
  canSwitch,
  canRefresh,
  refresh,
  showProposal,
  desktopState,
  runCommand,
  captureView,
  acknowledged,
}: {
  workspace?: Workspace;
  loading: boolean;
  canSwitch: (independent?: boolean) => boolean;
  canRefresh: () => boolean;
  refresh: (s: Snapshot) => void;
  showProposal: (p?: Proposal, restore?: boolean, replacing?: boolean) => void;
  desktopState: (includeDrafts?: boolean) => DesktopState;
  runCommand: (command: DesktopCommand) => void;
  captureView: string;
  acknowledged: (id: string) => void;
}) {
  const root = projectRoot(location.pathname);
  const slug = root.split("/")[2] ?? "";
  const [session, setSession] = useState<Session>();
  const [recovery, setRecovery] = useState<ReloadRecovery>();
  // A native save panel can outlive a reload attempt. Keep its request
  // separate from the write hold and from the lifetime of the modal.
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [pollError, setPollError] = useState("");
  const [unacknowledgedId, setUnacknowledgedId] = useState<string>();
  const change = useRef("");

  const capturedView = useRef({ key: captureView, epoch: 0 });
  useLayoutEffect(() => {
    if (capturedView.current.key !== captureView)
      capturedView.current = { key: captureView, epoch: capturedView.current.epoch + 1 };
  }, [captureView]);

  const current = useEffectEvent(() => ({
    workspace,
    loading,
    canSwitch,
    canRefresh,
    refresh,
    showProposal,
    desktopState,
    runCommand,
  }));
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    let state: Session | undefined;
    let presented: string | undefined;
    let checkDraft: ReturnType<typeof blockoutReview> | undefined;
    let independentId: string | undefined;
    // Only Go can tell us when an interrupted authorization has settled.
    // Never resend the authorization or start another edit while recovering.
    let paused = false;
    let hold:
      | {
          id: string;
          workspace: Workspace;
          focused: Element | null;
          settled: boolean;
          failures: number;
        }
      | undefined;
    function releaseHold() {
      if (!hold) return;
      const { focused } = hold;
      hold = undefined;
      document.documentElement.inert = false;
      if (
        !controller.signal.aborted &&
        focused instanceof HTMLElement &&
        focused.isConnected &&
        document.activeElement === document.body
      )
        focused.focus({ preventScroll: true });
    }
    async function refreshHeld(signal: AbortSignal) {
      if (!hold) return;
      hold.settled = true;
      const latest = await readProjectSnapshot(undefined, signal);
      if (!latest || latest.project.id !== hold.workspace.snapshot.project.id)
        throw Error("The open project is unavailable.");
      if (controller.signal.aborted) return;
      if (
        current().workspace === hold.workspace &&
        latest.revision !== hold.workspace.snapshot.revision
      )
        current().refresh(latest);
      releaseHold();
    }
    let commandReply: { id: string; body: string; delivered: boolean } | undefined;
    const documentId = crypto.randomUUID();
    const invalidateView = () => {
      capturedView.current.epoch++;
    };
    window.addEventListener("pagehide", invalidateView, { signal: controller.signal });
    window.addEventListener("resize", invalidateView, { signal: controller.signal });
    document.addEventListener("visibilitychange", invalidateView, { signal: controller.signal });
    async function poll() {
      // Bound each request even if the transport stalls without rejecting.
      const attempt = new AbortController();
      const cancel = () => attempt.abort();
      controller.signal.addEventListener("abort", cancel, { once: true });
      const deadline = window.setTimeout(cancel, 12000);
      try {
        // Once Go has settled, retries are snapshot reads only.
        if (hold?.settled) {
          await refreshHeld(attempt.signal);
          state = undefined;
          return;
        }
        const query = new URLSearchParams({ slug, version: hold ? "" : (state?.version ?? "") });
        if (presented) query.set("presented", presented);
        const response = await fetch(`/desktop/live?${query}`, {
          cache: "no-store",
          signal: attempt.signal,
        });
        if (!response.ok) throw Error("Could not read the live session.");
        if (hold && response.status === 204) return;
        if (response.status !== 204) {
          const updated: Session = await response.json();
          if (controller.signal.aborted) return;
          if (hold) {
            if (updated.project?.writeId === hold.id) return;
            await refreshHeld(attempt.signal);
            if (controller.signal.aborted) return;
          }
          state = updated;
          setSession(updated);
          if (
            presented &&
            (presented !== updated.project?.proposal?.id || updated.project?.proposal?.stale)
          ) {
            const decision = updated.reviewDecision ?? updated.project?.lastDecision;
            current().showProposal(
              undefined,
              current().canRefresh() &&
                ((decision?.proposalId === presented &&
                  (decision.decision === "dismiss" || independentId === presented)) ||
                  (decision?.proposalId !== presented &&
                    updated.project?.proposal?.kind === "Tileset" &&
                    !updated.project.proposal.stale)),
              current().canRefresh() &&
                decision?.proposalId !== presented &&
                !!updated.project?.proposal &&
                updated.project.proposal.kind !== "Tileset" &&
                !updated.project.proposal.stale,
            );
            presented = undefined;
            checkDraft = undefined;
            independentId = undefined;
          }
        }
        if (controller.signal.aborted) return;
        if (!state) return;
        const view = current();
        if (
          !view.loading &&
          state.openId &&
          state.openId !== sessionStorage.getItem("cartquilt.live.open") &&
          (root === state.url || view.canSwitch())
        ) {
          projectDestination(state.url, state.name, state.path);
          sessionStorage.setItem("cartquilt.live.open", state.openId);
          if (root !== state.url) {
            location.assign(state.url);
            return;
          }
        }
        const writeId = state.project?.writeId;
        if (writeId && view.workspace) {
          const review = state.project?.reviewId;
          const candidate = state.project?.proposal;

          const confirmed =
            review &&
            candidate?.id === review &&
            !candidate.stale &&
            candidate.revision === view.workspace.snapshot.revision &&
            displayed(candidate)
              ? review
              : "";
          const draft =
            confirmed && confirmed === presented && candidate?.kind === "Blockout"
              ? checkDraft?.(view.workspace)
              : undefined;
          const independent = draft === "independent";
          const desktop = view.desktopState(!independent);
          let blocker = desktop.blockers[0];
          if (draft === "changed")
            blocker = "The local draft changed during review. Dismiss and request a fresh preview.";
          if (draft === "blocked")
            blocker =
              "The desktop has unsaved changes that may overlap or depend on this proposal. Dismiss it, resolve the draft and preview again.";
          if (draft === "history")
            blocker =
              "This change would remove Undo or Redo steps. Dismiss it and request a smaller change.";
          if (draft === "assets")
            blocker =
              "An artwork tile changed or cannot be verified. Dismiss the proposal and check the affected tiles before saving.";
          if (independent && desktop.externalRevision)
            blocker = "Resolve the external changes and request a fresh preview.";
          const readyToWrite =
            !blocker && !view.loading && view.canSwitch(independent) && view.canRefresh();
          if (readyToWrite && independent) independentId = confirmed;
          const answer = new URLSearchParams({
            displayed: confirmed,
            state: readyToWrite ? (independent ? "independent" : "clean") : (blocker ?? "busy"),
          });
          if (readyToWrite) {
            hold = {
              id: writeId,
              workspace: view.workspace,
              focused: document.activeElement,
              settled: false,
              failures: 0,
            };
            document.documentElement.inert = true;
          }
          const reply = await editorWrite(`/desktop/live/${slug}/${writeId}/write?${answer}`, {
            method: "POST",
            signal: attempt.signal,
          });
          if (!reply.ok && reply.status !== 409)
            throw Error("Could not synchronize the live edit.");
          if (readyToWrite) await refreshHeld(attempt.signal);
          // The write changed the session while the request was in flight.
          state = undefined;
          return;
        }
        const token = state.project?.change;
        if (token && token !== change.current && view.workspace && view.canRefresh()) {
          const revision = view.workspace.snapshot.revision;
          const latest = await readProjectSnapshot();
          const after = current();
          if (
            !controller.signal.aborted &&
            latest &&
            after.workspace === view.workspace &&
            after.workspace.snapshot.revision === revision &&
            after.canRefresh()
          ) {
            if (latest.revision !== revision) after.refresh(latest);
            change.current = token;
          }
        }
        const pending = state.project?.proposal;
        const ready = current();
        if (
          !controller.signal.aborted &&
          pending &&
          pending.id !== presented &&
          !pending.stale &&
          ready.canRefresh() &&
          ready.workspace?.snapshot.revision === pending.revision
        ) {
          if (pending.kind !== "Blockout" && pending.kind !== "Terrain") {
            ready.showProposal(pending);
            presented = pending.id;
          } else {
            const scene = ready.workspace.snapshot.project.scenes.find(
              ({ id }) => id === pending.candidate.sceneId,
            );
            if (scene) {
              if (pending.kind === "Terrain") {
                const { bounds, focus, layerId, requiredImages } = pending.candidate;
                const saved = scene;
                const baseline = saved.tileLayers.find(({ id }) => id === layerId);
                if (!baseline) throw Error("Terrain preview layer is unavailable.");
                const layer = decodeTerrainPreview(pending.candidate, saved, baseline);
                if (!layer) throw Error("Terrain preview has no changes.");
                ready.showProposal({
                  ...pending,
                  candidate: {
                    sceneId: scene.id,
                    layer,
                    saved,
                    bounds,
                    focus,
                    requiredImages: new Set(requiredImages),
                  },
                });
              } else {
                const blockout = decodeBlockout(
                  pending.candidate.blockout,
                  scene.width,
                  scene.height,
                );
                checkDraft = blockoutReview(ready.workspace, scene, blockout);
                ready.showProposal({ ...pending, candidate: { sceneId: scene.id, blockout } });
              }
              presented = pending.id;
            }
          }
        }
        const command = state.command;
        if (command && !current().loading) {
          if (commandReply?.id !== command.id) {
            let bounds: Bounds | undefined;
            let error: string | undefined;
            try {
              if (command.action === "capture") await waitForDesktopRender();
              if (
                command.action === "review-actor-move" &&
                command.actorMove?.action !== "dismiss"
              ) {
                const latest = await readProjectSnapshot(undefined, controller.signal);
                if (!latest || latest.revision !== command.actorMove?.baseRevision)
                  throw Error("The saved revision changed. Refresh and share again.");
              }
              if (controller.signal.aborted) return;
              current().runCommand(command);
              if (command.action === "capture")
                bounds = captureBounds(current().desktopState().desk);
            } catch (err) {
              error = (err as Error).message;
            }
            if (command.action !== "capture" && command.action !== "status")
              await waitForDesktopRender();
            if (controller.signal.aborted) return;
            commandReply = {
              id: command.id,
              body: JSON.stringify({
                state: current().desktopState(),
                bounds,
                error,
                viewToken: bounds ? `${documentId}/${capturedView.current.epoch}` : undefined,
              }),
              delivered: false,
            };
          }
          if (!commandReply.delivered) {
            const reply = await editorWrite(
              `/desktop/live/command/${command.id}?${new URLSearchParams({ slug })}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: commandReply.body,
                signal: controller.signal,
              },
            );
            if (!reply.ok && reply.status !== 409)
              throw Error("Could not answer the desktop command.");
            commandReply.delivered = true;
          }
        }
        if (!controller.signal.aborted) setPollError("");
      } catch (err) {
        if (controller.signal.aborted) return;
        if (hold?.settled && ++hold.failures >= 3) {
          // The native modal takes over input protection while automatic
          // retries are paused. Keep the old workspace private and read-only.
          paused = true;
          setPollError("");
          setRecovery({
            workspace: hold.workspace,
            retry: () => {
              if (!paused || !hold || controller.signal.aborted) return;
              paused = false;
              hold.failures = 0;
              document.documentElement.inert = true;
              setRecovery(undefined);
              void poll();
            },
          });
          return;
        }
        setPollError(
          hold ? "Checking the Live edit before resuming input. Retrying…" : (err as Error).message,
        );
      } finally {
        window.clearTimeout(deadline);
        controller.signal.removeEventListener("abort", cancel);
        if (!controller.signal.aborted && !paused) timer = window.setTimeout(poll, 500);
      }
    }
    void poll();
    return () => {
      controller.abort();
      releaseHold();
      clearTimeout(timer);
    };
  }, [root, slug]);
  const proposal = session?.project?.proposal;
  const acknowledgementId =
    proposal && !proposal.stale && proposal.revision === workspace?.snapshot.revision
      ? proposal.id
      : undefined;
  const acknowledgementError =
    acknowledgementId && unacknowledgedId === acknowledgementId
      ? "Could not acknowledge the preview. Retrying…"
      : "";
  // A delayed failure can arrive after editing resumes. Surface it without
  // reopening the modal or changing the result of the Live write.
  useEffect(() => {
    if (recovery || !downloadError) return;
    const timer = window.setTimeout(() => setDownloadError(""), 5000);
    return () => window.clearTimeout(timer);
  }, [downloadError, recovery]);
  const error = acknowledgementError || pollError || downloadError;

  const canAcknowledge = useEffectEvent(() => {
    return (
      proposal &&
      workspace &&
      !proposal.stale &&
      proposal.revision === workspace.snapshot.revision &&
      canRefresh() &&
      displayed(proposal)
    );
  });
  useEffect(() => {
    if (!acknowledgementId) return;
    const controller = new AbortController();
    let timer: number;
    async function acknowledge() {
      if (!acknowledgementId) return;
      try {
        if (canAcknowledge()) {
          const response = await editorWrite(`/desktop/live/${slug}/${acknowledgementId}/seen`, {
            method: "POST",
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          if (response.ok) {
            acknowledged(acknowledgementId);
            setUnacknowledgedId(undefined);
            return;
          }
          setUnacknowledgedId(acknowledgementId);
        }
      } catch {
        if (!controller.signal.aborted) setUnacknowledgedId(acknowledgementId);
      }
      if (!controller.signal.aborted) timer = window.setTimeout(acknowledge, 250);
    }
    void acknowledge();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [slug, acknowledgementId, acknowledged]);
  if (recovery) {
    const { workspace, retry } = recovery;
    const draft = [...workspace.documents.values()].find((doc) => doc.hasUnresolvedEdits);
    async function download() {
      if (!draft || downloading) return;
      setDownloading(true);
      setDownloadError("");
      try {
        await downloadDraft(workspace.snapshot.project.id, draft);
      } catch (err) {
        setDownloadError("Could not download the draft. " + (err as Error).message);
      } finally {
        setDownloading(false);
      }
    }
    return (
      <ReloadProjectDialog
        retry={retry}
        download={draft ? download : undefined}
        saving={downloading}
        error={downloadError}
      />
    );
  }
  const pendingOpen =
    session?.openId &&
    session.openId !== sessionStorage.getItem("cartquilt.live.open") &&
    session.url !== root;
  return (
    <ToastRegion windowCorner>
      {error ? (
        <div role="alert">{error}</div>
      ) : pendingOpen ? (
        <div role="status">Finish your current edits to open the live project.</div>
      ) : null}
    </ToastRegion>
  );
}
