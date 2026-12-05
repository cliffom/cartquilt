import { Events } from "/wails/runtime.js";
import { CartquiltSceneListChoice } from "./desktop-bindings/events/index.js";
import type { SceneListChoice } from "./desktop-bindings/cartquilt/cmd/cartquilt/desktop/models.js";

// Load this adapter only inside the desktop host, which serves the Wails runtime.
export function listenForSceneChoices(choose: (choice: SceneListChoice) => void) {
  return Events.On(CartquiltSceneListChoice, ({ data }) => choose(data));
}
