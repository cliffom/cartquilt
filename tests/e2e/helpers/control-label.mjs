// Compare painted glyphs with their button, including the bundled font’s metrics.
// Sample the full icon-and-label group when the action centers them together.
import assert from "node:assert/strict";

export async function checkControlLabel(button, { horizontal = false, includeIcon = false } = {}) {
  const label = button.locator(".ui-control-label");
  const sample = await label.evaluate(async (node, includeIcon) => {
    const style = getComputedStyle(node);
    const faces = await document.fonts.load(
      style.fontWeight + " " + style.fontSize + " " + style.fontFamily,
      node.textContent,
    );
    const control = node.closest("button, summary, label");
    const button = control.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    const icon = includeIcon ? control.querySelector("svg").getBoundingClientRect() : text;
    return {
      controlWidth: button.width,
      name: node.textContent,
      usesInter: faces.some(
        (face) => face.family.replace(/["']/g, "") === "Inter Variable" && face.status === "loaded",
      ),
      left: Math.floor(Math.min(text.left, icon.left) - button.left),
      right: Math.ceil(Math.max(text.right, icon.right) - button.left),
      fontSize: Number.parseFloat(getComputedStyle(node).fontSize),
    };
  }, includeIcon);
  assert.ok(sample.usesInter, sample.name + " should render with bundled Inter");
  const png = await button.screenshot({ scale: includeIcon ? "device" : "css" });
  const bounds = await button.evaluate(
    async (_, { png, left, right, fontSize, controlWidth }) => {
      const image = await createImageBitmap(
        new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: "image/png" }),
      );
      const { width, height } = image;
      const scale = width / controlWidth;
      left = Math.floor(left * scale);
      right = Math.ceil(right * scale);
      fontSize *= scale;
      const ctx = new OffscreenCanvas(width, height).getContext("2d");
      ctx.drawImage(image, 0, 0);
      image.close();
      const { data } = ctx.getImageData(0, 0, width, height);
      const background = (Math.floor(height / 2) * width + left - 2) * 4;
      let top = height,
        bottom = -1,
        first = width,
        last = -1;
      for (
        let y = Math.max(2, Math.floor(height / 2 - fontSize));
        y < Math.min(height - 2, height / 2 + fontSize);
        y++
      ) {
        for (let x = left; x < right; x++) {
          const i = (y * width + x) * 4;
          if (Math.max(...[0, 1, 2].map((c) => Math.abs(data[i + c] - data[background + c]))) < 16)
            continue;
          top = Math.min(top, y);
          bottom = y;
          first = Math.min(first, x);
          last = Math.max(last, x);
        }
      }
      return { top, bottom, first, last, width, height };
    },
    { ...sample, png: png.toString("base64") },
  );
  const { top, bottom, first, last, width, height } = bounds;
  const message = sample.name + " " + JSON.stringify(bounds);
  assert.ok(bottom >= top, message);
  // Allow for descenders and rounding at nonintegral display scales.
  assert.ok(Math.abs(top - (height - bottom - 1)) <= 4, message);
  if (horizontal) assert.ok(Math.abs(first - (width - last - 1)) <= (includeIcon ? 2 : 4), message);
}

export async function checkWorldControlLabels(page) {
  const sidebar = page.locator(".world-sidebar");
  await checkControlLabel(sidebar.getByRole("button", { name: "New scene", exact: true }), {
    horizontal: true,
    includeIcon: true,
  });
  await checkControlLabel(sidebar.locator(".world-list-item").first());
  for (const name of ["World overview", "Scene details"]) {
    const segment = page
      .locator(".ui-segmented-choice label")
      .filter({ has: page.getByRole("radio", { name, exact: true }) });
    await checkControlLabel(segment, { horizontal: true });
  }
}
