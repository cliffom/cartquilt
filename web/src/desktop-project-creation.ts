import { Events } from "/wails/runtime.js";
import { NewProject } from "./desktop-bindings/cartquilt/cmd/cartquilt/desktop/projectdialogservice.js";
import { CartquiltProjectCreation } from "./desktop-bindings/events/index.js";

export async function createProject(signal: AbortSignal, progress: (name: string) => void) {
  signal.throwIfAborted();
  const unsubscribe = Events.On(CartquiltProjectCreation, ({ data }) => {
    if (!signal.aborted) progress(data);
  });
  try {
    return await NewProject().cancelOn(signal);
  } finally {
    unsubscribe();
  }
}
