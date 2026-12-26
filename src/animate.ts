import type { EasingName, RGBA, TransitionOptions } from './types.js';
import { distance, lerp, mix } from './color.js';

/** Solve a cubic-bezier for y at x. Ten bisections are exact to about 0.001. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, t: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (low + high) / 2;
      if (at(x1, x2, mid) < x) low = mid;
      else high = mid;
    }
    return at(y1, y2, (low + high) / 2);
  };
}

/** The light edition has one curve and one color space, so it drops these. */
const CURVES: Record<EasingName, (t: number) => number> = /* @__PURE__ */ (() => ({
  linear: (t) => t,
  ease: bezier(0.25, 0.1, 0.25, 1),
  'ease-in': bezier(0.42, 0, 1, 1),
  'ease-out': bezier(0, 0, 0.58, 1),
  'ease-in-out': bezier(0.42, 0, 0.58, 1),
}))();

export type Transition = Required<TransitionOptions>;

export const DEFAULT_TRANSITION: Transition = { duration: 240, easing: 'ease-out', space: 'oklab' };

export function readTransition(
  value: TransitionOptions | number | false | undefined,
  fallback: Transition = DEFAULT_TRANSITION,
): Transition {
  if (value === undefined) return fallback;
  if (value === false) return { ...fallback, duration: 0 };
  if (__LIGHT__ || typeof value === 'number') return { ...fallback, duration: value as number };
  if (__LIGHT__) return fallback;
  const given = Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
  return { ...fallback, ...given };
}

/** One color that can be retargeted mid-flight without a jump. */
export class Tween {
  current: RGBA | null = null;
  target: RGBA | null = null;
  private _from: RGBA | null = null;
  private _start = 0;
  private _transition = DEFAULT_TRANSITION;

  /** Returns false when the target is already this color. */
  to(color: RGBA, transition: Transition, now: number): boolean {
    if (this.target && distance(this.target, color) < 0.002) return false;
    this.target = color;
    this._from = this.current;
    this._start = now;
    this._transition = transition;
    if (!this._from || transition.duration <= 0) this.current = color;
    return true;
  }

  get active() {
    return this.current !== this.target;
  }

  step(now: number) {
    if (!this.active || !this._from || !this.target) return;
    const { duration, easing, space } = this._transition;
    const t = Math.min(1, Math.max(0, (now - this._start) / duration));
    if (__LIGHT__) {
      this.current = t >= 1 ? this.target : lerp(this._from, this.target, 1 - (1 - t) ** 2);
      return;
    }
    if (!__LIGHT__) {
      const curve = typeof easing === 'function' ? easing : (CURVES[easing] ?? CURVES['ease-out']);
      this.current = t >= 1 ? this.target : mix(this._from, this.target, curve(t), space);
    }
  }

  finish() {
    this.current = this.target;
  }
}
