import type { Direction } from "../top-down.js";

export interface PlaytestGamepadInput {
  index: number;
  id: string;
  direction?: Direction;
  jump: boolean;
}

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
  return {
    index: controller.index,
    id: controller.id,
    direction:
      directionFor(dpadX, dpadY, platformer) ??
      directionFor(controller.axes[0] ?? 0, controller.axes[1] ?? 0, platformer),
    jump: platformer && pressed(0),
  };
}
