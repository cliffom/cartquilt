import type { PlaytestTransition, Snapshot } from "./model.js";
import { capturePlaytest, startPlaytest } from "./playtest.js";
import { supportsTraversal } from "./world-settings.js";

export function runSavedPlaytestRoute({ revision, project }: Snapshot, routeId: string) {
  const route = project.playtestRoutes?.find(({ id }) => id === routeId);
  if (!route) throw Error(`Unknown playtest route "${routeId}".`);
  const result = { revision, routeId };
  const fail = (message: string) => ({ ...result, passed: false, message });
  const scenes = new Map(project.scenes.map((scene) => [scene.id, scene]));
  const start = scenes.get(route.sceneId);
  if (!start) return fail(`Missing start scene "${route.sceneId}".`);
  if (route.entranceId && !start.entrances.some(({ id }) => id === route.entranceId))
    return fail(`Missing start entrance "${route.entranceId}" in ${start.name}.`);
  if (!supportsTraversal(start)) return fail(`Cannot start Play in ${start.name}.`);

  const expected = route.expect;
  if ("destinationSceneId" in expected && !scenes.has(expected.destinationSceneId))
    return fail(`Missing expected destination "${expected.destinationSceneId}".`);

  function mismatch(
    index: number,
    expected?: PlaytestTransition,
    actual?: PlaytestTransition,
    tick?: number,
  ) {
    function transitionLabel(transition?: PlaytestTransition) {
      if (!transition) return "none";
      const { sceneId, exitId, destination } = transition;
      return `${sceneId}/${exitId} to ${destination.sceneId}/${destination.entranceId}`;
    }
    return {
      ...fail(
        `Transition ${index + 1} expected ${transitionLabel(expected)}. Observed ${transitionLabel(actual)}.`,
      ),
      transition: { index, expected, actual, tick },
    };
  }

  function missingTarget({ sceneId, exitId, destination }: PlaytestTransition) {
    const target = scenes.get(destination.sceneId);
    if (!target) return `Missing expected destination "${destination.sceneId}".`;
    if (!target.entrances.some(({ id }) => id === destination.entranceId))
      return `Missing expected entrance "${destination.entranceId}" in ${target.name}.`;
    if (!scenes.get(sceneId)?.exits.some(({ id }) => id === exitId))
      return `Missing expected exit "${exitId}" in "${sceneId}".`;
  }

  try {
    const game = startPlaytest(
      capturePlaytest(
        start,
        (id) => {
          const scene = scenes.get(id);
          if (!scene) throw Error(`Missing connected scene "${id}".`);
          return scene;
        },
        route.entranceId,
        project.settings,
      ),
    );
    let index = 0;
    for (const span of route.inputs) {
      for (let i = 0; i < span.ticks; i++) {
        const event = game.step(span);
        if (!("transitions" in expected) || event?.kind !== "arrival") continue;
        const { sceneId, exitId, destination } = event;
        const next = expected.transitions[index];
        const missing = next && missingTarget(next);
        if (missing) return { ...fail(missing), transition: { index, expected: next } };
        if (
          !next ||
          next.sceneId !== sceneId ||
          next.exitId !== exitId ||
          next.destination.sceneId !== destination.sceneId ||
          next.destination.entranceId !== destination.entranceId
        )
          return mismatch(index, next, { sceneId, exitId, destination }, game.ticks);
        index++;
      }
    }

    if ("transitions" in expected && index < expected.transitions.length) {
      const next = expected.transitions[index];
      const missing = missingTarget(next);
      if (missing) return { ...fail(missing), transition: { index, expected: next } };
      return mismatch(index, next);
    }
    if ("destinationSceneId" in expected && game.scene.id !== expected.destinationSceneId)
      return {
        ...fail(
          `Expected to finish in ${scenes.get(expected.destinationSceneId)?.name}. Finished in ${game.scene.name}.`,
        ),
        sceneId: game.scene.id,
        expectedSceneId: expected.destinationSceneId,
        ticks: game.ticks,
      };
    return {
      ...result,
      passed: true,
      message: `Passed. Finished in ${game.scene.name}.`,
      sceneId: game.scene.id,
      ticks: game.ticks,
    };
  } catch (error) {
    return fail((error as Error).message);
  }
}
