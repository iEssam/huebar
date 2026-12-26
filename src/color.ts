import type { RGBA } from './types.js';

export const CLEAR: RGBA = [0, 0, 0, 0];

const clamp = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/** `rgb(…)` in both comma and space syntax, and `color(srgb …)`. */
const COLOR = /^(?:rgba?\(|color\(\s*(srgb)\s)\s*([^()]+)\)$/;
const CHANNEL = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?%?$/;

/** Parse the forms computed styles normally use, without touching the DOM. */
export function parseSimple(input: string): RGBA | null {
  const value = input.trim().toLowerCase();
  // Computed styles never use these, so the light edition leaves them to the canvas.
  if (!__LIGHT__ && value === 'transparent') return CLEAR;

  if (!__LIGHT__ && value[0] === '#') {
    let hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) hex = hex.replace(/./g, '$&$&');
    if (!/^(?:[\da-f]{6}|[\da-f]{8})$/.test(hex)) return null;
    const at = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
    return [at(0), at(2), at(4), hex.length === 8 ? at(6) : 1];
  }

  const m = COLOR.exec(value);
  const parts = m ? m[2]!.trim().split(/\s*[,/]\s*|\s+/) : [];
  if (!m || !/^[34]$/.test(`${parts.length}`) || !parts.every((part) => CHANNEL.test(part))) return null;
  const at = (i: number, scale: number) => clamp(parseFloat(parts[i]!) / (parts[i]!.endsWith('%') ? 100 : scale));
  const scale = m[1] ? 1 : 255;
  return [at(0, scale), at(1, scale), at(2, scale), parts[3] ? at(3, 1) : 1];
}

/** Source-over compositing: `top` painted on `under`. */
export function over(top: RGBA, under: RGBA): RGBA {
  const a = top[3] + under[3] * (1 - top[3]);
  if (a <= 0) return CLEAR;
  const mix = (i: 0 | 1 | 2) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a;
  return [mix(0), mix(1), mix(2), a];
}

export const fade = (c: RGBA, opacity: number): RGBA => [c[0], c[1], c[2], c[3] * opacity];

export function toHex(c: RGBA): string {
  const part = (n: number) => Math.round(clamp(n) * 255).toString(16).padStart(2, '0');
  return `#${part(c[0])}${part(c[1])}${part(c[2])}`;
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

type Triple = [number, number, number];

function toOklab(c: RGBA): Triple {
  const r = toLinear(c[0]);
  const g = toLinear(c[1]);
  const b = toLinear(c[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklab([L, a, b]: Triple, alpha: number): RGBA {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clamp(toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
    clamp(toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
    clamp(toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)),
    alpha,
  ];
}

/** Straight sRGB interpolation, alpha included. */
export const lerp = (a: RGBA, b: RGBA, t: number): RGBA => {
  const at = (i: 0 | 1 | 2 | 3) => a[i] + (b[i] - a[i]) * t;
  return [at(0), at(1), at(2), at(3)];
};

export function mix(a: RGBA, b: RGBA, t: number, space: 'oklab' | 'srgb' = 'oklab'): RGBA {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const plain = lerp(a, b, t);
  if (space === 'srgb') return plain;
  const p = toOklab(a);
  const q = toOklab(b);
  const at = (i: 0 | 1 | 2) => p[i] + (q[i] - p[i]) * t;
  return fromOklab([at(0), at(1), at(2)], plain[3]);
}

/** Largest channel difference, 0–1. */
export const distance = (a: RGBA, b: RGBA) =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

/** `dark` when white text has more contrast on the color than black text. */
export function schemeOf(c: RGBA): 'light' | 'dark' {
  const y = 0.2126 * toLinear(c[0]) + 0.7152 * toLinear(c[1]) + 0.0722 * toLinear(c[2]);
  return 1.05 / (y + 0.05) > (y + 0.05) / 0.05 ? 'dark' : 'light';
}

let scratch: CanvasRenderingContext2D | null | undefined;
const cache = new Map<string, RGBA | null>();

/** Convert any color the browser understands (oklch, P3, named) through one pixel. */
function viaCanvas(value: string): RGBA | null {
  if (scratch === undefined) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    scratch = canvas.getContext?.('2d', { willReadFrequently: true }) ?? null;
  }
  if (!scratch) return null;
  // An invalid assignment leaves fillStyle alone, so two sentinels expose it.
  scratch.fillStyle = '#000';
  scratch.fillStyle = value;
  const first = scratch.fillStyle;
  scratch.fillStyle = '#fff';
  scratch.fillStyle = value;
  if (first !== scratch.fillStyle) return null;
  scratch.clearRect(0, 0, 1, 1);
  scratch.fillRect(0, 0, 1, 1);
  const d = scratch.getImageData(0, 0, 1, 1).data;
  return [d[0]! / 255, d[1]! / 255, d[2]! / 255, d[3]! / 255];
}

/** Parse a context-free CSS color. Results are cached. */
export function parseColor(value: string): RGBA | null {
  const simple = parseSimple(value);
  if (simple) return simple;
  let hit = cache.get(value);
  if (hit === undefined) {
    if (cache.size > 200) cache.clear();
    cache.set(value, (hit = viaCanvas(value)));
  }
  return hit;
}

const CONTEXTUAL = /var\(|currentcolor|light-dark\(|canvas|field|text|inherit/i;

/** Parse any CSS color, resolving custom properties and theme colors against `scope`. */
export function resolveColor(value: string, scope?: Element | null): RGBA | null {
  if (!CONTEXTUAL.test(value)) return parseColor(value);
  const parent = scope && !/^(?:canvas|img|video|input|textarea|iframe)$/i.test(scope.localName)
    ? scope
    : document.documentElement;
  const probe = document.createElement('i');
  probe.setAttribute('data-huebar-ui', '');
  probe.style.cssText = 'position:absolute;visibility:hidden;transition:none!important';
  probe.style.backgroundColor = value;
  if (!probe.style.backgroundColor) return null;
  parent.append(probe);
  const computed = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return parseColor(computed);
}
