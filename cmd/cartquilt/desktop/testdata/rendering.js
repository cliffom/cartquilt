function renderingScenario(command) {
  const dialog = document.querySelector(".scene-playtest[open]");
  const button = (root, name) => root?.querySelector(`button[aria-label="${name}"]`);
  const read = () => {
    const play = document.querySelector(".scene-playtest[open]");
    if (!play) return;
    const room = play.querySelector(".scene-playtest-room");
    const player = room?.querySelector(".scene-playtest-player");
    const canvas = room?.querySelector("canvas.artwork-preview-surface");
    return {
      room: play.querySelector(".scene-playtest-title h2")?.textContent,
      arrival: play.querySelector(".scene-playtest-traversal-status")?.textContent,
      mode: play.querySelector(".scene-playtest-run")?.dataset.mode,
      ticks: Number(play.querySelector(".scene-playtest-clock [data-ticks]")?.dataset.ticks),
      paused: play.querySelector(".scene-playtest-run-status")?.textContent.includes("Paused"),
      position: player && ["x", "y"].map((axis) => Number(player.style.getPropertyValue(`--player-${axis}`))),
      surface: canvas && [canvas.width, canvas.height],
      pixelRatio: devicePixelRatio,
    };
  };
  if (command === "rendering-record") {
    const request = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    let time = performance.now();
    let sequence = 0;
    const callbacks = new Map();
    window.requestAnimationFrame = (callback) => {
      callbacks.set(++sequence, callback);
      return sequence;
    };
    window.cancelAnimationFrame = (id) => callbacks.delete(id);
    performance.now = () => time;
    window.renderingClock = {
      advance(ticks) {
        for (let i = 0; i < ticks; i++) {
          time += 1000 / 60 + 0.001;
          const frame = [...callbacks.values()];
          callbacks.clear();
          for (const callback of frame) callback(time);
        }
      },
      restore() {
        window.requestAnimationFrame = request;
        window.cancelAnimationFrame = cancel;
        delete performance.now;
        delete window.renderingClock;
      },
    };
    button(document, "Play World")?.click();
  }
  if (command === "rendering-start-recording") button(dialog, "Record")?.click();
  if (command === "rendering-first-span") window.renderingClock.advance(1);
  if (command === "rendering-cross" || command === "rendering-finish-route") {
    const view = dialog.querySelector(".scene-playtest-viewport");
    const key = (type) => view.dispatchEvent(new KeyboardEvent(type, {key: "ArrowRight", bubbles: true, cancelable: true}));
    key("keydown");
    window.renderingClock.advance(command === "rendering-cross" ? 236 : 120);
    key("keyup");
  }
  if (command === "rendering-close-recording") {
    button(dialog, "Close playtest")?.click();
    window.renderingClock.restore();
  }
  if (command === "rendering-open") button(document, "Play World")?.click();
  if (command === "rendering-replay") {
    window.renderingResult = undefined;
    const transitions = [];
    const steady = [];
    let previous = performance.now();
    let room = read()?.room;
    let afterTransition = false;
    let awaitingResume = false;
    let pauses = 0;
    const sample = (time) => {
      const status = read();
      if (!status) {
        window.renderingResult = { closed: true };
        return;
      }
      if (status.paused) {
        if (!awaitingResume) {
          // The app pauses after a long frame gap. Use the normal control and
          // keep the stall visible in the measurements.
          (afterTransition ? transitions : steady).push(time - previous);
          pauses++;
          awaitingResume = true;
          button(dialog, "Resume")?.click();
        }
        previous = time;
        requestAnimationFrame(sample);
        return;
      }
      awaitingResume = false;
      const interval = time - previous;
      if (status.room !== room || afterTransition) transitions.push(interval);
      else steady.push(interval);
      afterTransition = status.room !== room;
      previous = time;
      room = status.room;
      if (status.mode === "complete") {
        // Return summaries instead of posting every frame through the observer.
        steady.sort((a, b) => a - b);
        transitions.sort((a, b) => a - b);
        const stats = (frames) => ({
          median: frames[Math.ceil(frames.length * 0.5) - 1],
          p95: frames[Math.ceil(frames.length * 0.95) - 1],
          p99: frames[Math.ceil(frames.length * 0.99) - 1],
          worst: frames.at(-1),
          missed: frames.reduce((count, ms) => count + Math.max(0, Math.round((ms * 60) / 1000) - 1), 0),
        });
        window.renderingResult = { steady: stats(steady), transitions: stats(transitions), pauses };
      } else requestAnimationFrame(sample);
    };
    button(dialog, "Replay")?.click();
    requestAnimationFrame(sample);
  }
  return { ...read(), result: window.renderingResult };
}
