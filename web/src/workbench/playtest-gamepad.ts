import type { Direction } from "../top-down.js";

const gbcButtonIndexes = { a: 0, b: 1, select: 8, start: 9 } as const;

export type GbcButton = keyof typeof gbcButtonIndexes;
export type GbcInput = Direction | GbcButton;
export type GbcBindings = Partial<Record<GbcButton, "jump" | "pause">>;

export function isGbcButton(input: GbcInput): input is GbcButton {
  return Object.hasOwn(gbcButtonIndexes, input);
}

export interface PlaytestGamepadInput {
  index: number;
  id: string;
  direction?: Direction;
  secondary?: Direction;
  buttons: GbcButton[];
}

const standardButtonIndexes = Object.entries(gbcButtonIndexes) as [GbcButton, number][];
// Browser indices 0 and 1 are the bottom and right positions. The SN30 Pro labels them B and A.
const sn30ProButtonIndexes: [GbcButton, number][] = [
  ["a", 1],
  ["b", 0],
  ["select", gbcButtonIndexes.select],
  ["start", gbcButtonIndexes.start],
];
const stickDeadZone = 0.4;

function directionFor(x: number, y: number, platformer: boolean): Direction | undefined {
  if (!platformer && Math.abs(y) > Math.abs(x)) {
    if (Math.abs(y) >= stickDeadZone) return y < 0 ? "up" : "down";
  } else if (Math.abs(x) >= stickDeadZone) {
    return x < 0 ? "left" : "right";
  }
}

export function readPlaytestGamepad(platformer: boolean): PlaytestGamepadInput | undefined {
  let gamepads: (Gamepad | null)[];
  try {
    gamepads = navigator.getGamepads?.() ?? [];
  } catch {
    // A browser embedding policy can disable the Gamepad API.
    return;
  }
  const controller = gamepads.find((pad) => pad?.connected && pad.mapping === "standard");
  if (!controller) return;
  const pressed = (index: number) => Boolean(controller.buttons[index]?.pressed);
  const dpadX = Number(pressed(15)) - Number(pressed(14));
  const dpadY = Number(pressed(13)) - Number(pressed(12));
  const buttonIndexes = /\bsn30\s*pro\b/i.test(controller.id)
    ? sn30ProButtonIndexes
    : standardButtonIndexes;
  const useDpad = !!directionFor(dpadX, dpadY, platformer);
  const x = useDpad ? dpadX : (controller.axes[0] ?? 0),
    y = useDpad ? dpadY : (controller.axes[1] ?? 0);
  const direction = directionFor(x, y, platformer);
  const secondary =
    !platformer && Math.abs(x) >= stickDeadZone && Math.abs(y) >= stickDeadZone
      ? direction === "left" || direction === "right"
        ? directionFor(0, y, false)
        : directionFor(x, 0, false)
      : undefined;
  return {
    index: controller.index,
    id: controller.id,
    direction,
    secondary,
    buttons: buttonIndexes.filter(([, index]) => pressed(index)).map(([button]) => button),
  };
}
