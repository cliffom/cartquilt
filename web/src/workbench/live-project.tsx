import { ToastRegion } from "./ui/toast-region.js";
import { useEffect, useRef, useState, useEffectEvent } from "react";
import { projectDestination } from "../project-access.js";
import { projectRoot } from "../editor-route.js";
import { editorWrite } from "../desktop.js";
import type { Blockout } from "../blockout-model.js";
import type { Scene, Snapshot, Workspace } from "../model.js";
import { decodeBlockout } from "../model.js";
import { readProjectSnapshot } from "./world-service.js";

type Route = {
  sourceSceneId: string;
  destinationSceneId: string;
  exit: Scene["exits"][number];
  entrance: Scene["entrances"][number];
};
export type Proposal = { id: string; revision: string; stale?: boolean } & (
  | { kind: "Blockout"; candidate: { sceneId: string; blockout: Blockout } }
  | {
      kind: "Connection";
      candidate: Route & { returnRoute?: Route };
    }
);
export type CanvasProposal = Extract<Proposal, { kind: "Blockout" }>;
type Session = {
  version: string;
  url: string;
  openId: string;
  path: string;
  name: string;
  project?: { writeId?: string; change: string; proposal?: Proposal } | null;
};

export function LiveProject({
  workspace,
  loading,
  canSwitch,
  canRefresh,
  refresh,
  showProposal,
}: {
  workspace?: Workspace;
  loading: boolean;
  canSwitch: () => boolean;
  canRefresh: () => boolean;
  refresh: (s: Snapshot) => void;
  showProposal: (p?: Proposal) => void;
}) {
  const root = projectRoot(location.pathname);
  const slug = root.split("/")[2] ?? "";
  const [session, setSession] = useState<Session>();
  const [pollError, setPollError] = useState("");
  const [unacknowledgedId, setUnacknowledgedId] = useState<string>();
  const change = useRef("");

  const current = useEffectEvent(() => ({
    workspace,
    loading,
    canSwitch,
    canRefresh,
    refresh,
    showProposal,
  }));
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    let state: Session | undefined;
    let presented: string | undefined;
    async function poll() {
      try {
        const query = new URLSearchParams({ slug, version: state?.version ?? "" });
        const response = await fetch(`/desktop/live?${query}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw Error("Could not read the live session.");
        if (response.status !== 204) {
          const updated: Session = await response.json();
          if (controller.signal.aborted) return;
          state = updated;
          setSession(updated);
          if (
            presented &&
            (presented !== updated.project?.proposal?.id || updated.project?.proposal?.stale)
          ) {
            current().showProposal();
            presented = undefined;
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
          const clean = !view.loading && view.canSwitch() && view.canRefresh();
          const rootElement = document.documentElement;
          const focused = document.activeElement;
          if (clean) rootElement.inert = true;
          try {
            const reply = await editorWrite(
              `/desktop/live/${slug}/${writeId}/write?state=${clean ? "clean" : "busy"}`,
              {
                method: "POST",
                signal: controller.signal,
              },
            );
            if (!reply.ok && reply.status !== 409)
              throw Error("Could not synchronize the live edit.");
            if (reply.ok && clean) {
              const latest = await readProjectSnapshot();
              if (
                latest &&
                !controller.signal.aborted &&
                current().workspace === view.workspace &&
                latest.revision !== view.workspace.snapshot.revision
              )
                current().refresh(latest);
            }
          } finally {
            if (clean) {
              rootElement.inert = false;
              if (
                !controller.signal.aborted &&
                focused instanceof HTMLElement &&
                focused.isConnected &&
                document.activeElement === document.body
              )
                focused.focus({ preventScroll: true });
            }
          }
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
          if (pending.kind === "Connection") {
            ready.showProposal(pending);
            presented = pending.id;
          } else {
            const scene = ready.workspace.documents.get(pending.candidate.sceneId)?.scene;
            if (scene) {
              const blockout = decodeBlockout(
                pending.candidate.blockout,
                scene.width,
                scene.height,
              );
              ready.showProposal({ ...pending, candidate: { sceneId: scene.id, blockout } });
              presented = pending.id;
            }
          }
        }
        if (!controller.signal.aborted) setPollError("");
      } catch (err) {
        if (!controller.signal.aborted) setPollError((err as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(poll, 500);
      }
    }
    void poll();
    return () => {
      controller.abort();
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
  const error = acknowledgementError || pollError;

  const canAcknowledge = useEffectEvent(() => {
    const canvas =
      proposal?.kind === "Blockout"
        ? document.querySelector<HTMLCanvasElement>(`canvas[data-live-proposal="${proposal.id}"]`)
        : undefined;
    return (
      proposal &&
      workspace &&
      !proposal.stale &&
      proposal.revision === workspace.snapshot.revision &&
      !document.hidden &&
      canRefresh() &&
      (proposal.kind === "Blockout"
        ? canvas && canvas.width > 0 && canvas.height > 0 && canvas.getClientRects().length
        : [...document.querySelectorAll(`[data-live-route="${proposal.id}"]`)].filter(
            (el) => el.getClientRects().length,
          ).length === (proposal.candidate.returnRoute ? 2 : 1))
    );
  });
  useEffect(() => {
    if (!acknowledgementId) return;
    const controller = new AbortController();
    let timer: number;
    async function acknowledge() {
      try {
        if (canAcknowledge()) {
          const response = await editorWrite(`/desktop/live/${slug}/${acknowledgementId}/seen`, {
            method: "POST",
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          if (response.ok) {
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
  }, [slug, acknowledgementId]);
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
