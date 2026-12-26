import type { RGBA } from './types.js';

export type Media = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

export const isMedia = (el: Element): el is Media => /^(?:img|video|canvas)$/.test(el.localName);

/** True when the pixels can change without any DOM event. */
export const isLive = (el: Element | null) =>
  !!el && (el.localName === 'canvas' || (el.localName === 'video' && !(el as HTMLVideoElement).paused));

const SIZE = 4;
let context: CanvasRenderingContext2D | null = null;

interface Read {
  time: number;
  key: string;
  color: RGBA | null;
}
const reads = new WeakMap<Element, Map<string, Read>>();

function naturalSize(el: Media): [number, number] {
  if (el.localName === 'img') {
    const img = el as HTMLImageElement;
    return img.complete ? [img.naturalWidth, img.naturalHeight] : [0, 0];
  }
  if (el.localName === 'video') {
    const video = el as HTMLVideoElement;
    return video.readyState > 1 ? [video.videoWidth, video.videoHeight] : [0, 0];
  }
  return [el.width, el.height];
}

/** Map a point in the element's box to a source pixel, honoring object-fit. */
export function sourcePoint(
  box: { width: number; height: number },
  natural: readonly [number, number],
  fit: string,
  objectPosition: string,
  x: number,
  y: number,
): [number, number] | null {
  const [nw, nh] = natural;
  let sx = box.width / nw;
  let sy = box.height / nh;
  if (fit === 'cover') sx = sy = Math.max(sx, sy);
  else if (fit === 'contain') sx = sy = Math.min(sx, sy);
  else if (fit === 'none') sx = sy = 1;
  else if (fit === 'scale-down') sx = sy = Math.min(1, sx, sy);
  const place = (word: string | undefined, spare: number) => {
    const n = parseFloat(word ?? '50%');
    if (Number.isNaN(n)) return spare / 2;
    return word?.endsWith('px') ? n : (spare * n) / 100;
  };
  const [px, py] = objectPosition.split(' ');
  const u = (x - place(px, box.width - nw * sx)) / sx;
  const v = (y - place(py, box.height - nh * sy)) / sy;
  return u < 0 || v < 0 || u > nw || v > nh ? null : [u, v];
}

/**
 * Average a small patch of an image, video frame, or canvas.
 * Returns `null` when the pixels are cross-origin, not loaded, or already
 * cleared (a WebGL buffer read outside its own frame).
 */
export function mediaAt(el: Media, slot: string, x: number, y: number, now: number, interval: number, force: boolean): RGBA | null {
  let slots = reads.get(el);
  if (!slots) reads.set(el, (slots = new Map()));
  const previous = slots.get(slot);
  const natural = naturalSize(el);
  const box = el.getBoundingClientRect();
  const still = el.localName === 'img';
  const key = still
    ? `${(el as HTMLImageElement).currentSrc}|${natural}|${Math.round((y - box.top) / 8)}|${Math.round(box.width)}`
    : '';
  if (previous && !force && previous.key === key && (still || now - previous.time < interval)) {
    return previous.color;
  }

  let color: RGBA | null = null;
  if (natural[0] > 0 && natural[1] > 0 && box.width > 0 && box.height > 0) {
    const style = getComputedStyle(el);
    const point = sourcePoint(box, natural, style.objectFit, style.objectPosition, x - box.left, y - box.top);
    if (point) {
      const patch = Math.max(1, Math.round(Math.min(natural[0], natural[1]) * 0.02));
      const left = Math.min(Math.max(0, point[0] - patch / 2), natural[0] - patch);
      const top = Math.min(Math.max(0, point[1] - patch / 2), natural[1] - patch);
      try {
        if (!context) {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = SIZE;
          context = canvas.getContext('2d', { willReadFrequently: true });
        }
        if (context) {
          context.clearRect(0, 0, SIZE, SIZE);
          context.drawImage(el, left, top, patch, patch, 0, 0, SIZE, SIZE);
          const data = context.getImageData(0, 0, SIZE, SIZE).data;
          let r = 0;
          let g = 0;
          let b = 0;
          let a = 0;
          for (let i = 0; i < data.length; i += 4) {
            const alpha = data[i + 3]!;
            r += data[i]! * alpha;
            g += data[i + 1]! * alpha;
            b += data[i + 2]! * alpha;
            a += alpha;
          }
          if (a > 0) color = [r / a / 255, g / a / 255, b / a / 255, a / (SIZE * SIZE * 255)];
        }
      } catch {
        context = null; // A cross-origin draw taints the scratch canvas for good.
      }
    }
  }

  // An empty read of a canvas usually means the frame was already presented.
  if (!color && previous?.color && el.localName === 'canvas') color = previous.color;
  slots.set(slot, { time: now, key, color });
  return color;
}
