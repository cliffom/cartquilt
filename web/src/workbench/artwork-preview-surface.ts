import { drawTileLayers } from "../artwork.js";
import { artworkImage } from "../artwork-model.js";
import { artworkInArea } from "../artwork-regions.js";
import type { TileArea } from "../grid-geometry.js";
import type { Point, Scene } from "../model.js";
import { gbcViewportTiles, pixelsPerTile } from "../project-constants.js";

const minimumRegions = 512;
const maxThumbnailAxis = 128;
const cameraMargin = 4;
const maxCachedImages = 256;
const tileImages = new Map<string, HTMLImageElement>();

export function needsArtworkSurface(scene: Scene) {
  return (
    scene.tileLayers.reduce((total, layer) => total + (layer.hidden ? 0 : layer.tiles.length), 0) >=
    minimumRegions
  );
}

function loadTile(url: string, cacheable: boolean) {
  const cached = cacheable ? tileImages.get(url) : undefined;
  if (cached) {
    tileImages.delete(url);
    tileImages.set(url, cached);
    return cached;
  }
  const image = new Image();
  if (!cacheable) {
    image.src = url;
    return image;
  }
  image.addEventListener(
    "error",
    () => {
      if (tileImages.get(url) === image) tileImages.delete(url);
    },
    { once: true },
  );
  image.src = url;
  tileImages.set(url, image);
  if (tileImages.size > maxCachedImages) {
    const oldest = tileImages.keys().next();
    if (!oldest.done) tileImages.delete(oldest.value);
  }
  return image;
}

export function makeArtworkSurface(
  art: HTMLElement,
  scene: Scene,
  versions: ReadonlyMap<string, string> | undefined,
  viewport: boolean,
) {
  if (!needsArtworkSurface(scene)) return;
  if (!viewport && (scene.width > maxThumbnailAxis || scene.height > maxThumbnailAxis)) return;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.className = "artwork-preview-surface";
  canvas.setAttribute("aria-hidden", "true");
  const after =
    art.querySelector(":scope > .background") ?? art.querySelector(":scope > .blockout-layer");
  if (after) after.after(canvas);
  else art.prepend(canvas);

  const layers = scene.tileLayers.filter(({ hidden }) => !hidden);
  const patterns = new Map<string, CanvasPattern>();
  const images = new Map<string, HTMLImageElement>();
  const loading = new AbortController();
  let area: TileArea | undefined;
  let pending = 0;

  function repaint() {
    pending = 0;
    if (!area || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    for (const layer of layers) {
      const regions = viewport ? artworkInArea(layer.tiles, area) : layer.tiles;
      for (const { x, y, width, height, tile } of regions) {
        const left = Math.max(area.x, x);
        const top = Math.max(area.y, y);
        const right = Math.min(area.x + area.width, x + width);
        const bottom = Math.min(area.y + area.height, y + height);
        if (left >= right || top >= bottom) continue;
        let image = images.get(tile);
        if (!image) {
          const version = versions?.get(tile);
          const url = artworkImage("tile", tile, version);
          // Loose project files can change without acquiring an asset version.
          image = loadTile(url, url.startsWith("/starter/") || version !== undefined);
          images.set(tile, image);
          if (!image.complete)
            image.addEventListener(
              "load",
              () => {
                if (!pending) pending = requestAnimationFrame(repaint);
              },
              { once: true, signal: loading.signal },
            );
        }
        if (!image.naturalWidth) continue;

        const drawX = (left - area.x) * pixelsPerTile;
        const drawY = (top - area.y) * pixelsPerTile;
        if (left + 1 === right && top + 1 === bottom) {
          ctx.drawImage(image, drawX, drawY, pixelsPerTile, pixelsPerTile);
        } else {
          let pattern = patterns.get(tile);
          if (!pattern) {
            pattern = ctx.createPattern(image, "repeat") ?? undefined;
            if (!pattern) continue;
            if (image.naturalWidth !== pixelsPerTile || image.naturalHeight !== pixelsPerTile) {
              pattern.setTransform(
                new DOMMatrix().scale(
                  pixelsPerTile / image.naturalWidth,
                  pixelsPerTile / image.naturalHeight,
                ),
              );
            }
            patterns.set(tile, pattern);
          }
          ctx.fillStyle = pattern;
          ctx.fillRect(
            drawX,
            drawY,
            (right - left) * pixelsPerTile,
            (bottom - top) * pixelsPerTile,
          );
        }
      }
    }
  }

  function draw(camera: Point) {
    const left = Math.max(0, Math.floor(camera.x / pixelsPerTile));
    const top = Math.max(0, Math.floor(camera.y / pixelsPerTile));
    const right = Math.min(
      scene.width,
      Math.ceil(camera.x / pixelsPerTile) + gbcViewportTiles.width,
    );
    const bottom = Math.min(
      scene.height,
      Math.ceil(camera.y / pixelsPerTile) + gbcViewportTiles.height,
    );
    if (
      area &&
      left >= area.x &&
      top >= area.y &&
      right <= area.x + area.width &&
      bottom <= area.y + area.height
    )
      return;
    const x = viewport ? Math.max(0, left - cameraMargin) : 0;
    const y = viewport ? Math.max(0, top - cameraMargin) : 0;
    const width = (viewport ? Math.min(scene.width, right + cameraMargin) : scene.width) - x;
    const height = (viewport ? Math.min(scene.height, bottom + cameraMargin) : scene.height) - y;
    area = { x, y, width, height };
    if (canvas.width !== width * pixelsPerTile) canvas.width = width * pixelsPerTile;
    if (canvas.height !== height * pixelsPerTile) canvas.height = height * pixelsPerTile;
    canvas.style.left = `${(100 * x) / scene.width}%`;
    canvas.style.top = `${(100 * y) / scene.height}%`;
    canvas.style.width = `${(100 * width) / scene.width}%`;
    canvas.style.height = `${(100 * height) / scene.height}%`;
    if (pending) cancelAnimationFrame(pending);
    repaint();
  }

  return {
    draw,
    dispose() {
      loading.abort();
      if (pending) cancelAnimationFrame(pending);
      canvas.remove();
      canvas.width = 0;
    },
  };
}

export function deferWorldArtwork(
  art: HTMLElement,
  scene: Scene,
  versions?: ReadonlyMap<string, string>,
) {
  let active = true;
  let release: (() => void) | undefined;
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!active) return;
      if (entry?.isIntersecting && !release) {
        const surface = makeArtworkSurface(art, scene, versions, false);
        if (surface) {
          surface.draw({ x: 0, y: 0 });
          release = surface.dispose;
        } else {
          drawTileLayers(art, scene, true, versions);
          release = () => drawTileLayers(art, scene, false);
        }
      } else if (entry && !entry.isIntersecting && release) {
        release();
        release = undefined;
      }
    },
    { root: art.closest(".real-world-map"), rootMargin: "128px" },
  );
  observer.observe(art);
  return () => {
    active = false;
    observer.disconnect();
    release?.();
  };
}
