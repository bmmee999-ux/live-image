export type Orientation = 'portrait' | 'landscape';
export type Fit = 'cover' | 'contain';

export interface Config {
  orientation: Orientation;
  margin: number; // mm
  gap: number; // mm
  frame: number; // mm white frame inside cell
  fit: Fit;
  cutlines: boolean;
  copies: number;
  fillLast: boolean;
}

export interface Photo {
  id: string;
  name: string;
  url: string;
  img: HTMLImageElement;
}

export const PER_PAGE = 8;
export const A3 = { w: 297, h: 420 };

export const pageSize = (o: Orientation) =>
  o === 'portrait' ? { w: A3.w, h: A3.h } : { w: A3.h, h: A3.w };

export interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function getSlots(cfg: Config): Slot[] {
  const { w, h } = pageSize(cfg.orientation);
  const cols = cfg.orientation === 'portrait' ? 2 : 4;
  const rows = cfg.orientation === 'portrait' ? 4 : 2;
  const cw = (w - cfg.margin * 2 - cfg.gap * (cols - 1)) / cols;
  const ch = (h - cfg.margin * 2 - cfg.gap * (rows - 1)) / rows;
  const slots: Slot[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      slots.push({
        x: cfg.margin + c * (cw + cfg.gap),
        y: cfg.margin + r * (ch + cfg.gap),
        w: cw,
        h: ch,
      });
  return slots;
}

export function buildPages(photos: Photo[], cfg: Config): (Photo | null)[][] {
  const list: Photo[] = photos.flatMap((p) => Array.from({ length: cfg.copies }, () => p));
  if (list.length === 0) return [];
  if (cfg.fillLast && list.length % PER_PAGE !== 0) {
    const base = [...list];
    let i = 0;
    while (list.length % PER_PAGE !== 0) list.push(base[i++ % base.length]);
  }
  const pages: (Photo | null)[][] = [];
  for (let i = 0; i < list.length; i += PER_PAGE) {
    const chunk: (Photo | null)[] = list.slice(i, i + PER_PAGE);
    while (chunk.length < PER_PAGE) chunk.push(null);
    pages.push(chunk);
  }
  return pages;
}

export function renderPageCanvas(
  page: (Photo | null)[],
  cfg: Config,
  dpi: number
): HTMLCanvasElement {
  const { w, h } = pageSize(cfg.orientation);
  const k = dpi / 25.4; // px per mm
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  const slots = getSlots(cfg);

  slots.forEach((s, i) => {
    const p = page[i];
    const x = s.x * k,
      y = s.y * k,
      sw = s.w * k,
      sh = s.h * k;
    if (p) {
      const f = cfg.frame * k;
      const ix = x + f,
        iy = y + f,
        iw = sw - f * 2,
        ih = sh - f * 2;
      const img = p.img;
      const ir = img.naturalWidth / img.naturalHeight;
      const br = iw / ih;
      if (cfg.fit === 'cover') {
        let sx = 0,
          sy = 0,
          sW = img.naturalWidth,
          sH = img.naturalHeight;
        if (ir > br) {
          sW = img.naturalHeight * br;
          sx = (img.naturalWidth - sW) / 2;
        } else {
          sH = img.naturalWidth / br;
          sy = (img.naturalHeight - sH) / 2;
        }
        ctx.drawImage(img, sx, sy, sW, sH, ix, iy, iw, ih);
      } else {
        let dw = iw,
          dh = ih;
        if (ir > br) dh = iw / ir;
        else dw = ih * ir;
        ctx.drawImage(img, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh);
      }
    }
    if (cfg.cutlines) {
      ctx.strokeStyle = '#9ca3af';
      ctx.lineWidth = Math.max(1, 0.2 * k);
      ctx.setLineDash([3 * k, 2 * k]);
      ctx.strokeRect(x, y, sw, sh);
      ctx.setLineDash([]);
    }
  });
  return canvas;
}
