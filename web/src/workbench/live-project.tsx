import { useEffect, useRef, useState, useEffectEvent } from "react";
import { projectRoot } from "../editor-route.js";
import { editorWrite } from "../desktop.js";
import type { Blockout } from "../blockout-model.js";
import type { Scene, Snapshot, Workspace } from "../model.js";
import { terrainColors } from "./blockout-renderer.js";
import { ActionButton } from "./ui/controls.js";
import { readProjectSnapshot } from "./world-service.js";

type Proposal = { id: string; revision: string } & (
  | { kind: "Blockout"; candidate: { sceneId: string; blockout: Blockout } }
  | {
      kind: "Connection";
      candidate: {
        sourceSceneId: string;
        destinationSceneId: string;
        exit: Scene["exits"][number];
        entrance: Scene["entrances"][number];
      };
    }
);
type Session = {
  url: string;
  openId: string;
  project?: { change: string; proposal?: Proposal } | null;
};

export function LiveProject({
  workspace,
  loading,
  canSwitch,
  canRefresh,
  refresh,
}: {
  workspace?: Workspace;
  loading: boolean;
  canSwitch: () => boolean;
  canRefresh: () => boolean;
  refresh: (s: Snapshot) => void;
}) {
  const root = projectRoot(location.pathname);
  const slug = root.split("/")[2] ?? "";
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const change = useRef("");
  const previous = useRef("");
  const current = useEffectEvent(() => ({ workspace, loading, canSwitch, canRefresh, refresh }));
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const response = await fetch("/desktop/live?slug=" + encodeURIComponent(slug), {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw Error("Could not read the live session.");
        const raw = await response.text();
        const state: Session = JSON.parse(raw);
        if (controller.signal.aborted) return;
        if (raw !== previous.current) {
          setSession(state);
          previous.current = raw;
          setError("");
        }
        const view = current();
        if (
          !view.loading &&
          state.openId &&
          state.openId !== sessionStorage.getItem("cartquilt.live.open") &&
          (root === state.url || view.canSwitch())
        ) {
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
      } catch (err) {
        if (!controller.signal.aborted) setError((err as Error).message);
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
  useEffect(() => {
    if (!proposalId || !workspace) return;
    const controller = new AbortController();
    void editorWrite(`/desktop/live/${slug}/${proposalId}/seen`, {
      method: "POST",
      signal: controller.signal,
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [slug, proposalId, workspace]);
  async function decide(action: string) {
    if (!proposal || saving) return;
    setSaving(true);
    try {
      const response = await editorWrite(`/desktop/live/${slug}/${proposal.id}/${action}`, {
        method: "POST",
      });
      if (!response.ok) throw Error(await response.text());
      setSession((s) => s && { ...s, project: s.project && { ...s.project, proposal: undefined } });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }
  if (!proposal || !workspace)
    return error ? (
      <p role="alert">{error}</p>
    ) : session?.openId &&
      session.openId !== sessionStorage.getItem("cartquilt.live.open") &&
      session.url !== root ? (
      <p role="status">Finish your current edits to open the live project.</p>
    ) : null;
  const scene = (id: string) => workspace.snapshot.project.scenes.find((s) => s.id === id);
  const stale = proposal.revision !== workspace.snapshot.revision;
  return (
    <section className="live-proposal" aria-label="Live proposal">
      <h2>{proposal.kind} proposal</h2>
      {proposal.kind === "Connection" ? (
        [
          { id: proposal.candidate.sourceSceneId, point: proposal.candidate.exit },
          { id: proposal.candidate.destinationSceneId, point: proposal.candidate.entrance },
        ].map(({ id, point }) => (
          <p key={point.id}>
            {scene(id)?.name ?? id} · {point.name} ({point.x}, {point.y}){" "}
            {"width" in point && "height" in point
              ? ` · ${point.width} × ${point.height} tiles`
              : ""}
          </p>
        ))
      ) : (
        <BlockoutMap
          scene={scene(proposal.candidate.sceneId)}
          candidate={proposal.candidate.blockout}
        />
      )}
      {stale && <p role="status">Project changed. Request a fresh preview.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="world-actions">
        <ActionButton
          type="button"
          disabled={saving || stale}
          onClick={() => void decide("accept")}
        >
          Accept proposal
        </ActionButton>
        <ActionButton
          variant="plain"
          type="button"
          disabled={saving}
          onClick={() => void decide("dismiss")}
        >
          Dismiss
        </ActionButton>
      </div>
    </section>
  );
}
function BlockoutMap({ scene, candidate }: { scene?: Scene; candidate: Blockout }) {
  if (!scene) return null;
  return (
    <figure>
      <figcaption>
        {scene.name} · {candidate.profile}
      </figcaption>
      <svg
        viewBox={`0 0 ${scene.width} ${scene.height}`}
        role="img"
        aria-label={`Candidate terrain and elements for ${scene.name}`}
      >
        <title>Proposed blockout</title>
        {(candidate.terrain ?? []).map((t) => (
          <rect
            key={`${t.x},${t.y}`}
            x={t.x}
            y={t.y}
            width={t.width}
            height={t.height}
            fill={terrainColors[t.kind]}
          >
            <title>{t.kind}</title>
          </rect>
        ))}
        {(candidate.collisionOverrides ?? []).map((t) => (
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
            <title>{t.kind}</title>
          </rect>
        ))}
        {(candidate.elements ?? []).map((t) => (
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
            <title>{t.label || t.kind}</title>
          </rect>
        ))}
      </svg>
    </figure>
  );
}
