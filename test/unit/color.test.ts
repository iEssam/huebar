import { describe, expect, it } from 'vitest';
import { distance, mix, over, parseSimple, schemeOf, toHex } from '../../src/color.js';
import type { RGBA } from '../../src/types.js';

const hex = (value: string) => parseSimple(value)!;

describe('parseSimple', () => {
  it.each([
    ['#fff', '#ffffff', 1],
    ['#0a0b0c80', '#0a0b0c', 0.502],
    ['rgb(255, 128, 0)', '#ff8000', 1],
    ['rgba(255, 128, 0, 0.5)', '#ff8000', 0.5],
    ['rgb(255 128 0 / 50%)', '#ff8000', 0.5],
    ['color(srgb 1 0.5 0 / 0.25)', '#ff8000', 0.25],
    ['transparent', '#000000', 0],
  ])('reads %s', (input, expected, alpha) => {
    const color = hex(input);
    expect(toHex(color)).toBe(expected);
    expect(color[3]).toBeCloseTo(alpha, 2);
  });

  it.each(['', 'red', '#12', '#ggg', 'rgb(1, 2)', 'oklch(0.5 0.1 20)'])('leaves %j to the browser', (input) => {
    expect(parseSimple(input)).toBeNull();
  });

  it('clamps out-of-range channels', () => {
    expect(toHex(hex('color(srgb 1.2 -0.1 0)'))).toBe('#ff0000');
  });
});

describe('over', () => {
  it('composites translucent colors', () => {
    expect(toHex(over([0, 0, 0, 0.5], [1, 1, 1, 1]))).toBe('#808080');
  });
  it('keeps partial alpha', () => {
    expect(over([1, 0, 0, 0.5], [0, 0, 0, 0])).toEqual([1, 0, 0, 0.5]);
  });
});

describe('mix', () => {
  const a = hex('#0033ff');
  const b = hex('#ffee00');
  it('returns the exact ends', () => {
    expect(mix(a, b, 0)).toBe(a);
    expect(mix(a, b, 1)).toBe(b);
  });
  it('round-trips through oklab', () => {
    for (const c of ['#000000', '#ffffff', '#e5482d', '#0f3d2e']) {
      expect(distance(mix(hex(c), hex(c), 0.5), hex(c))).toBeLessThan(0.003);
    }
  });
  it('interpolates sRGB linearly on request', () => {
    expect(toHex(mix([0, 0, 0, 1], [1, 1, 1, 1], 0.5, 'srgb'))).toBe('#808080');
  });
});

describe('schemeOf', () => {
  it.each<[string, 'light' | 'dark']>([['#fff', 'light'], ['#000', 'dark'], ['#f2d338', 'light'], ['#0f3d2e', 'dark']])(
    '%s is %s',
    (color, scheme) => expect(schemeOf(hex(color) as RGBA)).toBe(scheme),
  );
});
