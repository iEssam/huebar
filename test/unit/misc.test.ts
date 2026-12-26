import { describe, expect, it } from 'vitest';
import { DEFAULT_TRANSITION, readTransition, Tween } from '../../src/animate.js';
import { createHuebar } from '../../src/index.js';
import { sourcePoint } from '../../src/media.js';
import type { RGBA } from '../../src/types.js';
import { describeViewport } from '../../src/viewport.js';

const BLACK: RGBA = [0, 0, 0, 1];
const WHITE: RGBA = [1, 1, 1, 1];
const linear = { duration: 100, easing: 'linear', space: 'srgb' } as const;

describe('readTransition', () => {
  it('accepts every shorthand', () => {
    expect(readTransition(undefined)).toBe(DEFAULT_TRANSITION);
    expect(readTransition(false).duration).toBe(0);
    expect(readTransition(90).duration).toBe(90);
    expect(readTransition({ space: 'srgb', duration: undefined })).toEqual({ ...DEFAULT_TRANSITION, space: 'srgb' });
  });
});

describe('Tween', () => {
  it('takes the first color at once', () => {
    const t = new Tween();
    expect(t.to(BLACK, linear, 0)).toBe(true);
    expect(t.current).toBe(BLACK);
  });
  it('retargets from where it is', () => {
    const t = new Tween();
    t.to(BLACK, linear, 0);
    t.to(WHITE, linear, 0);
    t.step(50);
    expect(t.current![0]).toBeCloseTo(0.5);
    t.to(BLACK, linear, 50);
    expect(t.current![0]).toBeCloseTo(0.5);
    t.step(100);
    expect(t.current![0]).toBeCloseTo(0.25);
    t.step(151);
    expect(t.active).toBe(false);
  });
  it('ignores a repeat of its target', () => {
    const t = new Tween();
    t.to(BLACK, linear, 0);
    expect(t.to([0.001, 0, 0, 1], linear, 5)).toBe(false);
  });
});

describe('sourcePoint', () => {
  const box = { width: 100, height: 100 };
  it('maps cover, contain and fill', () => {
    expect(sourcePoint(box, [200, 100], 'fill', '50% 50%', 50, 0)).toEqual([100, 0]);
    expect(sourcePoint(box, [200, 100], 'cover', '50% 50%', 0, 0)).toEqual([50, 0]);
    expect(sourcePoint(box, [200, 100], 'cover', '0% 50%', 0, 0)).toEqual([0, 0]);
    expect(sourcePoint(box, [200, 100], 'contain', '50% 50%', 50, 0)).toBeNull();
  });
});

describe('describeViewport', () => {
  const safeArea = { top: 59, right: 0, bottom: 34, left: 0 };
  const input = { small: 660, large: 760, current: 660, inner: 660, visual: null, safeArea };
  it('tracks the toolbar from expanded to collapsed', () => {
    expect(describeViewport(input)).toMatchObject({ dynamic: true, collapsed: 0 });
    expect(describeViewport({ ...input, current: 710 }).collapsed).toBe(0.5);
    expect(describeViewport({ ...input, current: 760 }).collapsed).toBe(1);
  });
  it('is static without dynamic toolbars', () => {
    expect(describeViewport({ ...input, large: 660 })).toMatchObject({ dynamic: false, collapsed: 0 });
  });
  it('separates a keyboard from pinch zoom', () => {
    expect(describeViewport({ ...input, visual: { height: 330, scale: 1, offsetTop: 0 } }).keyboard).toBe(330);
    expect(describeViewport({ ...input, visual: { height: 330, scale: 2, offsetTop: 0 } }).keyboard).toBe(0);
  });
});

describe('server rendering', () => {
  it('returns a safe instance without a document', () => {
    const bar = createHuebar({ colors: '#123456' });
    bar.set('#fff');
    bar.push('#000')();
    bar.on('change', () => {})();
    bar.destroy();
    expect(bar.state.top.color).toBe('#ffffff');
  });
});
