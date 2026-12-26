import type { ViewportState } from './types.js';

export const EMPTY_VIEWPORT: ViewportState = {
  height: 0,
  small: 0,
  large: 0,
  collapsed: 0,
  dynamic: false,
  keyboard: 0,
  safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
};

/** Shorter obstructions than this are toolbars or accessory bars, not keyboards. */
const KEYBOARD_MIN = 120;

/** Pure part of the measurement, kept separate so it can be tested. */
export function describeViewport(input: {
  small: number;
  large: number;
  current: number;
  inner: number;
  visual: { height: number; scale: number; offsetTop: number } | null;
  safeArea: ViewportState['safeArea'];
}): ViewportState {
  const { small, large, current, inner, visual, safeArea } = input;
  const range = large - small;
  const dynamic = range > 1;
  const covered = visual ? inner - visual.height * visual.scale - visual.offsetTop * visual.scale : 0;
  return {
    height: current,
    small,
    large,
    dynamic,
    collapsed: dynamic ? Math.round(Math.min(1, Math.max(0, (current - small) / range)) * 1000) / 1000 : 0,
    keyboard: covered > KEYBOARD_MIN ? Math.round(covered) : 0,
    safeArea,
  };
}

/** Measures viewport units and safe areas through one hidden element. */
export class ViewportProbe {
  private _host = document.createElement('div');
  private _units: HTMLElement[];

  constructor() {
    this._host.setAttribute('data-huebar-ui', '');
    this._host.setAttribute('aria-hidden', 'true');
    this._host.style.cssText =
      'all:initial;position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    this._units = ['svh', 'lvh', 'dvh'].map((unit) => {
      const el = document.createElement('div');
      // The first declaration covers browsers without the newer units.
      el.style.cssText = `position:absolute;width:0;height:100vh;height:100${unit}`;
      this._host.append(el);
      return el;
    });
  }

  _read(): ViewportState {
    if (!this._host.isConnected) document.documentElement.append(this._host);
    const style = getComputedStyle(this._host);
    const [small, large, current] = this._units.map((el) => el.getBoundingClientRect().height);
    const px = (value: string) => parseFloat(value) || 0;
    return describeViewport({
      small: small!,
      large: large!,
      current: current!,
      inner: innerHeight,
      visual: window.visualViewport ?? null,
      safeArea: {
        top: px(style.paddingTop),
        right: px(style.paddingRight),
        bottom: px(style.paddingBottom),
        left: px(style.paddingLeft),
      },
    });
  }

  _destroy() {
    this._host.remove();
  }
}
