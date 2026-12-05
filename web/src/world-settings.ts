import type { ActorFootprint, Exit, Project, Scene } from "./model.js";
import type { TileArea } from "./grid-geometry.js";

export type Facing = "up" | "down" | "left" | "right";
export type Velocity = "carry" | "reset";
export type Named = { id: string; name: string };
export type Movement = Named & {
  speed: number;
  acceleration: number;
  braking: number;
  directions: number;
  normalize: boolean;
  airControl: number;
  gravity: number;
  launchSpeed: number;
  maxFallSpeed: number;
};
export type GameplayCamera = Named & {
  mode: "fixed" | "follow";
  deadX: number;
  deadY: number;
  clamp: boolean;
};
export type Preset = Named & {
  width: number;
  height: number;
  movement?: string;
  layers?: string[];
};
export type SceneOptions = {
  movement?: string;
  camera?: string;
  bounds?: TileArea;
  region?: string;
  floor?: string;
  isolated?: boolean;
  facing?: Facing;
};
export type WorldSettings = {
  sceneSize?: Pick<Preset, "width" | "height">;
  movements?: Movement[];
  cameras?: GameplayCamera[];
  presets?: Preset[];
  regions?: Named[];
  floors?: Named[];
  movement?: string;
  camera?: string;
  preset?: string;
  start?: { sceneId: string; entranceId: string };
  footprint?: ActorFootprint;
  facing?: Facing;
  velocity?: Velocity;
  returnRoute?: boolean;
};

export const standardMovement: Movement = {
  id: "standard",
  name: "Standard",
  speed: 60,
  acceleration: 0,
  braking: 0,
  directions: 4,
  normalize: true,
  airControl: 1,
  gravity: 900,
  launchSpeed: 210,
  maxFallSpeed: 240,
};
export const standardCamera: GameplayCamera = {
  id: "follow",
  name: "Follow player",
  mode: "follow",
  deadX: 0,
  deadY: 0,
  clamp: true,
};
export const standardFootprint = { x: 0, y: 0, width: 8, height: 8 };
export const standardPreset: Preset = {
  id: "room",
  name: "Game Boy screen",
  width: 20,
  height: 18,
  layers: [],
};
export const facings: Facing[] = ["up", "down", "left", "right"];
export function resolveProfiles(w: WorldSettings = {}, o: SceneOptions = {}) {
  const movement =
    w.movements?.find((v) => v.id === (o.movement || w.movement)) ?? standardMovement;
  const camera = w.cameras?.find((v) => v.id === (o.camera || w.camera)) ?? standardCamera;
  return {
    movement,
    camera,
    movementSource: o.movement ? "Scene" : "World",
    cameraSource: o.camera ? "Scene" : "World",
    footprint: w.footprint ?? standardFootprint,
  };
}
function check(ok: unknown, label: string): asserts ok {
  if (!ok) throw Error(`Invalid ${label}`);
}
function number(n: unknown, min: number, max: number, whole = false) {
  return (
    typeof n === "number" &&
    Number.isFinite(n) &&
    n >= min &&
    n <= max &&
    (!whole || Number.isInteger(n))
  );
}
function object(v: unknown) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
export function checkFacing(v: unknown) {
  check(v === undefined || v === "" || facings.includes(v as Facing), "arrival facing");
}
export function checkVelocity(v: unknown) {
  check(v === undefined || v === "" || v === "carry" || v === "reset", "arrival velocity");
}
export function validateWorld(w: WorldSettings = {}, scenes: Scene[]) {
  check(object(w), "World settings");
  const catalogs = [w.movements, w.cameras, w.presets, w.regions, w.floors];
  for (const list of catalogs) {
    if (list === undefined) continue;
    check(Array.isArray(list), "World catalog");
    const ids = new Set();
    for (const item of list) {
      check(
        object(item) &&
          typeof item.id === "string" &&
          /^[a-z][a-z0-9-]*$/.test(item.id) &&
          typeof item.name === "string" &&
          item.name.trim() &&
          !ids.has(item.id),
        "profile, preset or group name and ID",
      );
      ids.add(item.id);
    }
  }
  function ref(list: Named[] | undefined, id: string | undefined, label: string) {
    check(id === undefined || id === "" || list?.some((p) => p.id === id), label + " reference");
  }
  for (const m of w.movements ?? []) {
    check(
      number(m.speed, 0.001, 960) &&
        number(m.acceleration, 0, 57600) &&
        number(m.braking, 0, 57600) &&
        (m.directions === 4 || m.directions === 8) &&
        typeof m.normalize === "boolean" &&
        number(m.airControl, 0, 1),
      "movement controls",
    );
    check(
      number(m.gravity, 0.001, 57600) &&
        number(m.launchSpeed, 0.001, 1920) &&
        m.launchSpeed * 60 >= m.gravity &&
        number(m.maxFallSpeed, 0.001, 1920),
      "jump trajectory (allow at least one tick to apex)",
    );
  }
  for (const c of w.cameras ?? [])
    check(
      (c.mode === "follow" || c.mode === "fixed") &&
        typeof c.clamp === "boolean" &&
        number(c.deadX, 0, 160, true) &&
        number(c.deadY, 0, 144, true),
      "gameplay camera",
    );
  for (const p of w.presets ?? []) {
    check(
      number(p.width, 1, 1024, true) &&
        number(p.height, 1, 1024, true) &&
        (p.layers === undefined ||
          (Array.isArray(p.layers) && p.layers.every((n) => typeof n === "string" && n.trim()))),
      "preset dimensions or layers",
    );
    ref(w.movements, p.movement, "preset movement");
  }
  ref(w.movements, w.movement, "World movement");
  ref(w.cameras, w.camera, "World camera");
  ref(w.presets, w.preset, "World preset");
  if (w.sceneSize !== undefined)
    check(
      object(w.sceneSize) &&
        number(w.sceneSize.width, 1, 1024, true) &&
        number(w.sceneSize.height, 1, 1024, true),
      "World scene dimensions",
    );
  const f = w.footprint;
  if (f !== undefined)
    check(
      object(f) &&
        number(f.width, 1, 8192, true) &&
        number(f.height, 1, 8192, true) &&
        number(f.x, -8192, 8192, true) &&
        number(f.y, -8192, 8192, true),
      "player footprint",
    );
  checkFacing(w.facing);
  checkVelocity(w.velocity);
  check(w.returnRoute === undefined || typeof w.returnRoute === "boolean", "return route");
  if (w.start !== undefined) {
    check(object(w.start), "World start");
    const s = scenes.find((s) => s.id === w.start?.sceneId);
    check(
      s && (w.start.entranceId === "" || s.entrances.some((e) => e.id === w.start?.entranceId)),
      "World starting scene or entrance",
    );
  }
  for (const s of scenes) {
    const o = s.options;
    if (o === undefined) continue;
    check(object(o), "scene options");
    ref(w.movements, o.movement, "scene movement");
    ref(w.cameras, o.camera, "scene camera");
    ref(w.regions, o.region, "scene region");
    ref(w.floors, o.floor, "scene floor");
    checkFacing(o.facing);
    check(o.isolated === undefined || typeof o.isolated === "boolean", "scene isolation");
    const b = o.bounds;
    if (b !== undefined)
      check(
        object(b) &&
          number(b.x, 0, s.width - 1, true) &&
          number(b.y, 0, s.height - 1, true) &&
          number(b.width, 1, s.width - b.x, true) &&
          number(b.height, 1, s.height - b.y, true),
        "scene camera bounds",
      );
  }
}
export function startingScene(project: Project) {
  const id = project.settings?.start?.sceneId;
  return id ? project.scenes.find((s) => s.id === id) : project.scenes[0];
}

export function supportsTraversal(scene: Scene, exit: Exit, settings?: WorldSettings) {
  return (
    scene.blockout.profile === "top-down" ||
    (scene.blockout.profile === "platformer" && !!(settings || exit.facing || exit.velocity))
  );
}

export const defaultView = { region: "", floor: "", compact: false, labels: false };
export type WorldView = typeof defaultView;
export function matchesView(scene: Scene, view: WorldView) {
  return (["region", "floor"] as const).every(
    (k) => !view[k] || view[k] === (scene.options?.[k] || "@none"),
  );
}
