import { drawTileLayers } from "../artwork.js";
import { artworkImage } from "../artwork-model.js";
import { artworkInArea } from "../artwork-regions.js";
import type { TileArea } from "../grid-geometry.js";
import type { Point, Scene } from "../model.js";
import { gbcViewportTiles, pixelsPerTile } from "../project-constants.js";

const minimumRegions = 512;
const maxThumbnailPixels = 1024;
const cameraMargin = 4;
const maxCachedImages = 256;
const preloadRequestBudget = 32;
const tileImages = new Map<string, HTMLImageElement>();

export function needsArtworkSurface(scene: Scene) {
  return (
    scene.tileLayers.reduce((total, layer) => total + (layer.hidden ? 0 : layer.tiles.length), 0) >=
    minimumRegions
  );
}

function loadTile(
  url: string,
  cache?: Map<string, HTMLImageElement>,
  priority: "auto" | "low" = "auto",
) {
  const cached = cache?.get(url);
  if (cached && cache) {
    cache.delete(url);
    cache.set(url, cached);
    if (priority === "auto") cached.fetchPriority = priority;
    return cached;
  }
  const image = new Image();
  image.fetchPriority = priority;
  if (cache) {
    image.addEventListener(
      "error",
      () => {
        if (cache.get(url) === image) cache.delete(url);
      },
      { once: true },
    );
    cache.set(url, image);
    if (cache.size > maxCachedImages) {
      const oldest = cache.keys().next();
      if (!oldest.done) cache.delete(oldest.value);
    }
  }
  image.src = url;
  return image;
}

function tileSource(
  tile: string,
  versions?: ReadonlyMap<string, string>,
  sessionImages?: Map<string, HTMLImageElement>,
) {
  const version = versions?.get(tile);
  const url = artworkImage("tile", tile, version);
  // The shared cache covers stable URLs. Loose files can change without a version.
  const cache = url.startsWith("/starter/") || version !== undefined ? tileImages : sessionImages;
  return { url, cache };
}

export type PlayArtwork = {
  images: Map<string, HTMLImageElement>;
  draw?: (camera: Point) => void;
};

export function preloadPlayArtwork(
  scene: Scene,
  camera: Point,
  scenes: readonly Scene[],
  images: Map<string, HTMLImageElement>,
  versions?: ReadonlyMap<string, string>,
) {
  function* nearby(room: Scene, center: Point, margin: number) {
    const halfWidth = Math.ceil(gbcViewportTiles.width / 2) + margin;
    const halfHeight = Math.ceil(gbcViewportTiles.height / 2) + margin;
    for (const layer of room.tileLayers) {
      if (layer.hidden) continue;
      for (const { x, y, width, height, tile } of layer.tiles) {
        if (
          x < center.x + halfWidth &&
          y < center.y + halfHeight &&
          x + width > center.x - halfWidth &&
          y + height > center.y - halfHeight
        )
          yield tile;
        // Yield for offscreen regions too, so a dense layer cannot hold the whole slice.
        else yield undefined;
      }
    }
  }

  function* tiles() {
    const rooms = new Map(scenes.map((room) => [room.id, room]));
    for (const { destination } of scene.exits) {
      const target = rooms.get(destination.sceneId);
      const entrance = target?.entrances.find(({ id }) => id === destination.entranceId);
      if (target && entrance) yield* nearby(target, entrance, cameraMargin);
    }
    yield* nearby(
      scene,
      {
        x: camera.x / pixelsPerTile + gbcViewportTiles.width / 2,
        y: camera.y / pixelsPerTile + gbcViewportTiles.height / 2,
      },
      gbcViewportTiles.width,
    );
  }

  const queue = tiles();
  const seen = new Set<string>();
  let remaining = preloadRequestBudget;
  let timer = window.setTimeout(loadBatch, 0);
  function loadBatch() {
    const end = performance.now() + 3;
    let item = queue.next();
    while (!item.done) {
      const tile = item.value;
      if (tile !== undefined && !seen.has(tile)) {
        seen.add(tile);
        const { url, cache } = tileSource(tile, versions, images);
        if (!cache?.has(url)) {
          loadTile(url, cache, "low");
          if (--remaining === 0) return;
        }
      }
      if (performance.now() >= end) {
        timer = window.setTimeout(loadBatch, 0);
        return;
      }
      item = queue.next();
    }
  }
  return () => window.clearTimeout(timer);
}

export function makeArtworkSurface(
  art: HTMLElement,
  scene: Scene,
  versions: ReadonlyMap<string, string> | undefined,
  play?: PlayArtwork,
) {
  if (!needsArtworkSurface(scene)) return;
  const viewport = play !== undefined;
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
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(
      canvas.width / (area.width * pixelsPerTile),
      canvas.height / (area.height * pixelsPerTile),
    );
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
          const { url, cache } = tileSource(tile, versions, play?.images);
          image = loadTile(url, cache);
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
    const pixelScale = viewport
      ? pixelsPerTile
      : Math.min(pixelsPerTile, maxThumbnailPixels / Math.max(width, height));
    const pixelWidth = Math.max(1, Math.round(width * pixelScale));
    const pixelHeight = Math.max(1, Math.round(height * pixelScale));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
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
        const surface = makeArtworkSurface(art, scene, versions);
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
