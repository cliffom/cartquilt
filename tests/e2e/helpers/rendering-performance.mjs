import { expect } from "../fixtures.mjs";

export const playDialog = (page) => page.getByRole("dialog", { name: /^Playtest / });

// Only the capture uses a manual frame clock. The timed replay uses the native frame scheduler.
export async function recordCrossing(page, inputs, arrivals) {
  const play = playDialog(page);
  await page.evaluate(() => {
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
    window.advanceRecording = (ticks) => {
      for (let i = 0; i < ticks; i++) {
        time += 1000 / 60 + 0.001;
        const frame = [...callbacks.values()];
        callbacks.clear();
        for (const callback of frame) callback(time);
      }
    };
    window.restoreRecordingClock = () => {
      window.requestAnimationFrame = request;
      window.cancelAnimationFrame = cancel;
      delete performance.now;
      delete window.advanceRecording;
      delete window.restoreRecordingClock;
    };
  });
  try {
    await page.getByRole("button", { name: "Play World", exact: true }).click();
    await play.getByRole("button", { name: "Record", exact: true }).click();
    await page.evaluate(() => window.advanceRecording(1)); // Reset the simulation clock.
    let elapsed = 0;
    for (const { ticks } of inputs) {
      await page.keyboard.down("ArrowRight");
      await page.evaluate((count) => window.advanceRecording(count), ticks);
      await page.keyboard.up("ArrowRight");
      elapsed += ticks;
      const arrival = arrivals.find(({ tick }) => tick === elapsed);
      if (arrival) {
        await expect(play.getByRole("status")).toHaveText(arrival.message);
      }
      await expect(play.getByRole("timer", { name: "Elapsed playtest time" })).toHaveAttribute(
        "data-ticks",
        String(elapsed),
      );
    }
    await play.getByRole("button", { name: "Stop recording", exact: true }).click();
    await play.getByRole("button", { name: "Close playtest", exact: true }).click();
  } finally {
    await page.evaluate(() => window.restoreRecordingClock());
  }
}

// Capture browser frame cadence. Scene changes are sampled on the frame that presents
// the new heading. Include the following interval to capture layout and paint after commit.
export async function sampleFrames(page, duration) {
  return page.evaluate((milliseconds) => {
    window.renderingSample = new Promise((resolve) => {
      const start = performance.now();
      const frames = [];
      let previous;
      function frame(timestamp) {
        const room = document.querySelector(".scene-playtest-title h2")?.textContent;
        const mode = document.querySelector(".scene-playtest-run")?.dataset.mode;
        const timer = document.querySelector(".scene-playtest-clock [data-ticks]");
        const paused = document
          .querySelector(".scene-playtest-run-status")
          ?.textContent.includes("Paused");
        if (previous !== undefined)
          frames.push({
            ms: timestamp - previous,
            room,
            mode,
            ticks: Number(timer?.dataset.ticks),
            paused,
          });
        previous = timestamp;
        if (
          timestamp - start >= milliseconds ||
          mode === "complete" ||
          (mode === "replaying" && paused) ||
          window.stopRenderingSample
        ) {
          window.stopRenderingSample = false;
          resolve(frames);
        } else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  }, duration);
}

export function frameStats(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const percentile = (fraction) => sorted[Math.ceil(sorted.length * fraction) - 1];
  return {
    median: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    worst: sorted.at(-1),
    missed: values.reduce((total, ms) => total + Math.max(0, Math.round((ms * 60) / 1000) - 1), 0),
    frames: values.length,
  };
}
