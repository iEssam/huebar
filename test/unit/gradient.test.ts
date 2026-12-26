import { describe, expect, it } from 'vitest';
import { toHex } from '../../src/color.js';
import { gradientAt, split } from '../../src/gradient.js';

const at = (image: string, x: number, y: number, w = 100, h = 100) => toHex(gradientAt(image, w, h, x, y));
const BLACK = 'rgb(0, 0, 0)';
const WHITE = 'rgb(255, 255, 255)';

describe('split', () => {
  it('ignores commas inside functions', () => {
    expect(split('rgb(1, 2, 3) 10%, #fff')).toEqual(['rgb(1, 2, 3) 10%', '#fff']);
  });
});

describe('linear gradients', () => {
  it('run downward by default', () => {
    const g = `linear-gradient(${BLACK}, ${WHITE})`;
    expect([at(g, 50, 0), at(g, 50, 50), at(g, 50, 100)]).toEqual(['#000000', '#808080', '#ffffff']);
  });
  it('honor angles and sides', () => {
    expect(at(`linear-gradient(90deg, ${BLACK}, ${WHITE})`, 100, 3)).toBe('#ffffff');
    expect(at(`linear-gradient(to left, ${BLACK}, ${WHITE})`, 100, 3)).toBe('#000000');
    expect(at(`linear-gradient(0.5turn, ${BLACK}, ${WHITE})`, 9, 100)).toBe('#ffffff');
  });
  it('put the midpoint on the other diagonal for corner keywords', () => {
    const g = `linear-gradient(to top right, ${BLACK}, ${WHITE})`;
    expect(at(g, 0, 0, 200, 50)).toBe('#808080');
    expect(at(g, 200, 50, 200, 50)).toBe('#808080');
    expect(at(g, 200, 0, 200, 50)).toBe('#ffffff');
  });
  it('place stops by px, percent and even spacing', () => {
    expect(at(`linear-gradient(${BLACK} 20px, ${WHITE} 40px)`, 0, 30)).toMatch(/^#(7f|80)/);
    expect(at(`linear-gradient(${BLACK}, rgb(255, 0, 0), ${WHITE})`, 0, 50)).toBe('#ff0000');
    expect(at(`linear-gradient(${BLACK} 0% 50%, ${WHITE} 50% 100%)`, 0, 60)).toBe('#ffffff');
  });
  it('repeat', () => {
    expect(at(`repeating-linear-gradient(${BLACK} 0px, ${WHITE} 20px)`, 0, 50)).toMatch(/^#(7f|80)/);
  });
  it('accept an interpolation space', () => {
    expect(at(`linear-gradient(to right in oklab, ${BLACK}, ${WHITE})`, 0, 0)).toBe('#000000');
  });
  it('fade to transparent without darkening', () => {
    const c = gradientAt('linear-gradient(rgb(255, 0, 0), rgba(0, 0, 0, 0))', 100, 100, 0, 50);
    expect(toHex(c)).toBe('#ff0000');
    expect(c[3]).toBeCloseTo(0.5);
  });
});

describe('radial and conic gradients', () => {
  it('measure from the centre', () => {
    const g = `radial-gradient(circle closest-side, ${BLACK}, ${WHITE})`;
    expect([at(g, 50, 50), at(g, 50, 25), at(g, 50, 0)]).toEqual(['#000000', '#808080', '#ffffff']);
  });
  it('honor positions and explicit sizes', () => {
    expect(at(`radial-gradient(40px at 0% 0%, ${BLACK}, ${WHITE})`, 20, 0)).toBe('#808080');
  });
  it('sweep clockwise from the top', () => {
    expect(at(`conic-gradient(${BLACK} 0deg, ${WHITE} 180deg)`, 100, 50)).toBe('#808080');
  });
});

describe('layers', () => {
  it('composite in order and skip images', () => {
    expect(at(`linear-gradient(rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0.5)), url("a.png"), linear-gradient(${WHITE}, ${WHITE})`, 5, 5)).toBe('#808080');
  });
  it('are transparent when absent', () => {
    expect(gradientAt('none', 10, 10, 0, 0)[3]).toBe(0);
    expect(gradientAt('url("a.png")', 10, 10, 0, 0)[3]).toBe(0);
  });
});
