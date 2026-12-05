import type { Project } from "./model.js";
import { startingScene, supportsTraversal } from "./world-settings.js";
import { resolveTopDownCollision } from "./top-down-collision.js";
import { resolvePlatformerCollision } from "./platformer-collision.js";
import { playtestSpawn } from "./playtest-spawn.js";

export function worldChecks(project: Project) {
  const findings: { sceneId: string; entranceId?: string; message: string }[] = [];
  const start = startingScene(project);
  if (!start) return findings;
  const byId = new Map(project.scenes.map((s) => [s.id, s]));
  const reached = new Set([start.id]);
  for (const id of reached) {
    const source = byId.get(id);
    if (!source) continue;
    for (const exit of source.exits) {
      if (!supportsTraversal(source, exit, project.settings)) continue;
      const target = byId.get(exit.destination.sceneId);
      if (target && supportsTraversal(target, exit, project.settings)) reached.add(target.id);
    }
  }
  for (const s of project.scenes) {
    if (!reached.has(s.id) && !s.options?.isolated)
      findings.push({ sceneId: s.id, message: `${s.name} is unreachable from ${start.name}.` });
    if (!s.entrances.length || s.blockout.profile === "logo") continue;
    const cellAt =
      s.blockout.profile === "platformer"
        ? resolvePlatformerCollision(
            s.width,
            s.height,
            s.blockout.terrain,
            s.blockout.collisionOverrides,
          ).cellAt
        : resolveTopDownCollision(
            s.width,
            s.height,
            s.blockout.terrain,
            s.actors,
            s.blockout.collisionOverrides,
          );
    for (const e of s.entrances) {
      try {
        playtestSpawn(s.blockout, cellAt, e, s.width, s.height, project.settings?.footprint);
      } catch (error) {
        findings.push({
          sceneId: s.id,
          entranceId: e.id,
          message: `${s.name} · ${(error as Error).message}`,
        });
      }
    }
  }
  return findings;
}
