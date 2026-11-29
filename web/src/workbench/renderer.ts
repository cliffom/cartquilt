import { colors, type Material, type PreviewScene } from "./fixture.js";
export function tile(ctx: CanvasRenderingContext2D, kind: Material, x: number, y: number) {
  ctx.fillStyle = colors[kind];
  ctx.fillRect(x, y, 8, 8);
  if (kind === "empty") return;
  ctx.fillStyle = kind === "grass" ? "#b2be75" : kind === "water" ? "#91b6b8" : "#c2a078";
  ctx.fillRect(x, y, 8, kind === "grass" ? 2 : 1);
  ctx.fillRect(x + 2, y + 4, 3, 1);
  ctx.fillStyle = kind === "grass" ? "#3c604a" : "#514c46";
  ctx.fillRect(x + 5, y + 6, 2, 1);
  ctx.fillRect(x + 1, y + 7, 2, 1);
  if (kind === "flower") {
    ctx.fillStyle = "#f1d8a0";
    ctx.fillRect(x + 3, y, 2, 3);
    ctx.fillRect(x + 2, y + 1, 4, 1);
  }
}
export function drawScene(
  canvas: HTMLCanvasElement,
  scene: PreviewScene,
  options: {
    art: boolean;
    collision: boolean;
    actors: boolean;
    grid: boolean;
    selected?: number;
    hover?: number;
    gbcFrame?: boolean;
    actorId?: string | null;
  },
  sprite?: HTMLImageElement,
) {
  if (canvas.width !== scene.width * 8) canvas.width = scene.width * 8;
  if (canvas.height !== scene.height * 8) canvas.height = scene.height * 8;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = options.art ? "#b6cfab" : "#293139";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (options.art) {
    for (let x = 0; x < canvas.width; x += 8) {
      const h = 26 + Math.floor(16 * Math.sin(x / 31));
      ctx.fillStyle = "#94b49a";
      ctx.fillRect(x, 50 - h, 8, canvas.height);
      ctx.fillStyle = "#7d9c82";
      ctx.fillRect(x, 76 + Math.floor(12 * Math.sin(x / 23)), 8, canvas.height);
    }
    for (let x = 15; x < canvas.width; x += 47) {
      ctx.fillStyle = "#597b64";
      ctx.fillRect(x, 34, 5, 73);
      ctx.fillStyle = "#6b916d";
      ctx.fillRect(x - 10, 22, 25, 15);
      ctx.fillRect(x - 5, 14, 16, 12);
    }
  }
  scene.cells.forEach((c, i) => {
    const x = (i % scene.width) * 8,
      y = Math.floor(i / scene.width) * 8;
    if (options.art && c.art !== "empty") tile(ctx, c.art, x, y);
    if (!options.art && options.collision && c.solid) {
      ctx.fillStyle = "#6b7880";
      ctx.fillRect(x, y, 8, 8);
    }
    if (options.collision && c.solid) {
      ctx.fillStyle = "#c8585877";
      ctx.fillRect(x, y, 8, 8);
      ctx.strokeStyle = "#f2a08c";
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(x, y + 8);
      ctx.lineTo(x + 8, y);
      ctx.stroke();
    }
  });
  if (options.actors)
    for (const actor of scene.actors) {
      if (sprite?.complete && sprite.naturalWidth)
        ctx.drawImage(sprite, actor.x * 8, actor.y * 8, 16, 16);
      else {
        ctx.fillStyle = "#e8d0a1";
        ctx.fillRect(actor.x * 8 + 4, actor.y * 8, 8, 12);
      }
    }
  if (options.grid) {
    ctx.strokeStyle = "#182c2533";
    ctx.lineWidth = 0.5;
    for (let x = 0; x < canvas.width; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  }
  if (options.gbcFrame) {
    ctx.strokeStyle = "#e4f0ee";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    const x = Math.max(
      0,
      Math.min(canvas.width - 160, ((options.selected ?? 0) % scene.width) * 8 - 80),
    );
    ctx.strokeRect(x + 0.5, 0.5, Math.min(159, canvas.width - 1), Math.min(143, canvas.height - 1));
    ctx.setLineDash([]);
  }
  if (options.actorId && options.actors) {
    const a = scene.actors.find((a) => a.id === options.actorId);
    if (a) {
      ctx.strokeStyle = "#d9f0ee";
      ctx.strokeRect(a.x * 8 + 0.5, a.y * 8 + 0.5, 15, 15);
    }
  }
  ctx.strokeStyle = "#f6e6a0";
  ctx.lineWidth = 1;
  for (const i of [
    ...(options.hover === undefined ? [] : [options.hover]),
    ...(options.selected === undefined ? [] : [options.selected]),
  ])
    ctx.strokeRect((i % scene.width) * 8 + 0.5, Math.floor(i / scene.width) * 8 + 0.5, 7, 7);
}
