import { useEffect, useRef, useState, useEffectEvent } from "react";
import { projectDestination } from "../project-access.js";
import { projectRoot } from "../editor-route.js";
import { editorWrite } from "../desktop.js";
import type { Blockout } from "../blockout-model.js";
import type { Scene, Snapshot, Workspace, Point } from "../model.js";
import { terrainColors } from "./blockout-renderer.js";
import { decodeBlockout } from "../model.js";
import { readProjectSnapshot } from "./world-service.js";

type Route = {
  sourceSceneId: string;
  destinationSceneId: string;
  exit: Scene["exits"][number];
  entrance: Scene["entrances"][number];
};
type Proposal = { id: string; revision: string; stale?: boolean } & (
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
  project?: { change: string; proposal?: Proposal } | null;
};

export function LiveProject({
  workspace,
  loading,
  canSwitch,
  canRefresh,
  refresh,
  showBlockout,
}: {
  workspace?: Workspace;
  loading: boolean;
  canSwitch: () => boolean;
  canRefresh: () => boolean;
  refresh: (s: Snapshot) => void;
  showBlockout: (p?: CanvasProposal) => void;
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
    showBlockout,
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
          if (presented && presented !== updated.project?.proposal?.id) {
            current().showBlockout();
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
          pending?.kind === "Blockout" &&
          pending.id !== presented &&
          !pending.stale &&
          ready.canRefresh() &&
          ready.workspace?.snapshot.revision === pending.revision
        ) {
          const scene = ready.workspace.documents.get(pending.candidate.sceneId)?.scene;
          if (scene) {
            const blockout = decodeBlockout(pending.candidate.blockout, scene.width, scene.height);
            ready.showBlockout({ ...pending, candidate: { sceneId: scene.id, blockout } });
            presented = pending.id;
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
  const proposalId = proposal?.id;
  const acknowledgementError =
    proposalId && unacknowledgedId === proposalId
      ? "Could not acknowledge the preview. Retrying…"
      : "";
  const error = acknowledgementError || pollError;
  const pane = useRef<HTMLElement>(null);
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
        : pane.current?.getClientRects().length &&
          pane.current.querySelectorAll("figure svg").length ===
            (proposal.candidate.returnRoute ? 4 : 2))
    );
  });
  useEffect(() => {
    if (!proposalId) return;
    const controller = new AbortController();
    let timer: number;
    async function acknowledge() {
      try {
        if (canAcknowledge()) {
          const response = await editorWrite(`/desktop/live/${slug}/${proposalId}/seen`, {
            method: "POST",
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          if (response.ok) {
            setUnacknowledgedId(undefined);
            return;
          }
          setUnacknowledgedId(proposalId);
        }
      } catch {
        if (!controller.signal.aborted) setUnacknowledgedId(proposalId);
      }
      if (!controller.signal.aborted) timer = window.setTimeout(acknowledge, 250);
    }
    void acknowledge();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [slug, proposalId]);
  if (!proposal || !workspace)
    return error ? (
      <p role="alert">{error}</p>
    ) : session?.openId &&
      session.openId !== sessionStorage.getItem("cartquilt.live.open") &&
      session.url !== root ? (
      <p role="status">Finish your current edits to open the live project.</p>
    ) : null;
  const scene = (id: string) => workspace.snapshot.project.scenes.find((s) => s.id === id);
  const stale = proposal.stale || proposal.revision !== workspace.snapshot.revision;
  if (proposal.kind === "Blockout") {
    if (error) return <p role="alert">{error}</p>;
    if (stale)
      return (
        <p role="status">
          Waiting for the matching scene revision. Request a fresh preview if the project changed.
        </p>
      );
    return null;
  }
  return (
    <section ref={pane} className="live-proposal" aria-label="Live proposal">
      <h2>{proposal.kind} proposal</h2>
      <div className="live-endpoints">
        <RouteMaps route={proposal.candidate} scene={scene} />
        {proposal.candidate.returnRoute && (
          <RouteMaps route={proposal.candidate.returnRoute} scene={scene} returning />
        )}
      </div>
      {stale && <p role="status">Project changed. Request a fresh preview.</p>}
      {error && <p role="alert">{error}</p>}
      <p>Accept, revise, or dismiss in chat.</p>
    </section>
  );
}
function RouteMaps({
  route,
  scene,
  returning = false,
}: {
  route: Route;
  scene: (id: string) => Scene | undefined;
  returning?: boolean;
}) {
  const source = scene(route.sourceSceneId);
  const saved = source?.exits.find((exit) => exit.id === route.exit.id);
  function exitSetting(key: "facing" | "velocity") {
    const proposed = route.exit[key] || "World default";
    const previous = saved?.[key] || "World default";
    return saved && previous !== proposed ? `${previous} → ${proposed}` : proposed;
  }
  return (
    <>
      <EndpointMap
        scene={source}
        detail={`Arrival facing · ${exitSetting("facing")} · Arrival velocity · ${exitSetting("velocity")}`}
        endpoint={route.exit}
        label={returning ? "Return exit" : "Exit"}
      />
      <EndpointMap
        scene={scene(route.destinationSceneId)}
        detail={`Entrance facing · ${route.entrance.facing || "Scene facing"}`}
        endpoint={route.entrance}
        label={returning ? "Return arrival" : "Arrival"}
      />
    </>
  );
}
function EndpointMap({
  scene,
  endpoint,
  detail,
  label,
}: {
  scene?: Scene;
  endpoint: Point & { name: string; width?: number; height?: number };
  detail: string;
  label: string;
}) {
  if (!scene) return null;
  const blockout = scene.blockout;
  const caption = `${label} · ${scene.name} · ${endpoint.name} (${endpoint.x}, ${endpoint.y})${endpoint.width ? ` · ${endpoint.width} × ${endpoint.height} tiles` : ""}`;
  return (
    <figure>
      <figcaption>
        {caption}
        <div>{detail}</div>
      </figcaption>
      <svg viewBox={`0 0 ${scene.width} ${scene.height}`} role="img" aria-label={caption}>
        <title>{caption}</title>
        {(blockout.terrain ?? []).map((t) => (
          <rect
            key={`${t.x},${t.y}`}
            x={t.x}
            y={t.y}
            width={t.width}
            height={t.height}
            fill={terrainColors[t.kind]}
          >
            <title>
              {t.kind} ({t.x}, {t.y}), {t.width} × {t.height}
            </title>
          </rect>
        ))}
        {(blockout.collisionOverrides ?? []).map((t) => (
          <rect
            key={`override-${t.x},${t.y}`}
            x={t.x}
            y={t.y}
            width={t.width}
            height={t.height}
            fill="none"
            stroke={t.kind === "blocked" ? "red" : "white"}
            strokeWidth=".2"
          >
            <title>
              {t.kind} ({t.x}, {t.y}), {t.width} × {t.height}
            </title>
          </rect>
        ))}
        {(blockout.elements ?? []).map((t) => (
          <rect
            key={t.id}
            x={t.x}
            y={t.y}
            width={t.width}
            height={t.height}
            fill="none"
            stroke="currentColor"
            strokeWidth=".2"
          >
            <title>
              {t.label || t.kind} ({t.x}, {t.y})
            </title>
          </rect>
        ))}
        <rect
          x={endpoint.x}
          y={endpoint.y}
          width={endpoint.width ?? 1}
          height={endpoint.height ?? 1}
          fill="currentColor"
        >
          <title>{caption}</title>
        </rect>
      </svg>
    </figure>
  );
}
