/** `left` and `right` are the bars beside the page, as on a closed iPhone Duo or an iPhone in landscape. */
export type Edge = 'top' | 'bottom' | 'left' | 'right';

/** sRGB with alpha. Every channel is 0–1. */
export type RGBA = readonly [r: number, g: number, b: number, a: number];

/**
 * Any CSS color, including `var(--token)`. `'auto'` hands the edge back to
 * detection. `'transparent'` lets the page show through the bar in Safari 26+
 * on iPhone, and keeps the detected color everywhere else.
 */
export type BarColor = string;

/** One color for every bar, or one per edge. Edges you leave out are not touched. */
export type BarColors = BarColor | Partial<Record<Edge, BarColor | null>>;

export type EasingName = 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface TransitionOptions {
  /** Milliseconds. `0` switches immediately. Default `240`. */
  duration?: number;
  /** Named curve or a function from 0–1 to 0–1. Default `'ease-out'`. */
  easing?: EasingName | ((t: number) => number);
  /** Interpolation space. `oklab` avoids muddy midpoints. Default `'oklab'`. */
  space?: 'oklab' | 'srgb';
}

export interface HuebarOptions {
  /** Read colors from the page. Turn off for fully manual control. Default `true`. */
  auto?: boolean;
  /** Colors to hold from the start, overriding detection. */
  colors?: BarColors;
  /** Transition settings, a duration in ms, or `false` for none. */
  transition?: TransitionOptions | number | false;
  /** Skip transitions when the visitor prefers reduced motion. Default `true`. */
  respectReducedMotion?: boolean;
  /** Last chance to alter a color before it is painted. */
  adjust?: (color: string, edge: Edge) => string;

  /** Horizontal positions to read at the top and bottom, as fractions of the viewport width. Default `[0.1, 0.5, 0.9]`. */
  probes?: readonly number[];
  /** Distance from the viewport edge to read, in px. Default `2`. */
  probeOffset?: number;
  /**
   * Ignore elements narrower than this share of the viewport. Default `0.4`.
   * Elements more than 8px clear of both sides are always ignored.
   */
  minCoverage?: number;
  /** Read pixels from `<img>`, `<video>` and `<canvas>`. Default `true`. */
  media?: boolean;
  /** Milliseconds between reads of a moving canvas or video. Default `120`. */
  mediaInterval?: number;

  /** Maintain `<meta name="theme-color">` from the top color. Default `true`. */
  themeColor?: boolean;
  /** Add the fixed edge strips Safari 26+ reads. `'auto'` adds them in WebKit only. Default `'auto'`. */
  strips?: 'auto' | boolean;
  /** Pixels of each strip to show, fading out. `0` keeps them invisible. Default `0`. */
  stripFeather?: number;
  /**
   * Color the area Safari shows when a visitor pulls past the end of the page.
   * The page itself is not changed. `'auto'` does so on iPhone and iPad only.
   * Default `'auto'`.
   */
  overscroll?: 'auto' | boolean;
  /**
   * Which edge drives the root background. Chrome on Android uses the root
   * background for the bottom system bar. `'auto'` means `'bottom'` there and
   * `false` everywhere else.
   */
  root?: 'auto' | 'top' | 'bottom' | false;
  /** Publish `--huebar-*` custom properties on `:root`. Default `true`. */
  cssVars?: boolean;
}

export type ColorSource = 'auto' | 'manual' | 'layer';

export interface EdgeState {
  /** The color this edge is at, or moving to, as `#rrggbb`. */
  color: string;
  /** What decided it. */
  source: ColorSource;
  /** Whether light or dark text is readable on it. */
  scheme: 'light' | 'dark';
  /** The page is meant to show through this bar. `color` is then the page color behind it. */
  transparent: boolean;
}

export interface HuebarState {
  top: EdgeState;
  bottom: EdgeState;
  /** `null` unless Safari on iPhone leaves room for a bar beside the page. */
  left: EdgeState | null;
  right: EdgeState | null;
}

export interface ViewportState {
  /** Current visible height, in px (`100dvh`). */
  height: number;
  /** Height with the browser toolbars expanded (`100svh`). */
  small: number;
  /** Height with the browser toolbars collapsed (`100lvh`). */
  large: number;
  /** 0 when toolbars are fully expanded, 1 when fully collapsed. */
  collapsed: number;
  /** True when this browser has toolbars that resize the viewport. */
  dynamic: boolean;
  /** Height covered by the on-screen keyboard, when it can be measured. */
  keyboard: number;
  safeArea: { top: number; right: number; bottom: number; left: number };
}

/**
 * - `live`: follows changes at any time.
 * - `initial`: honors the color at load, then may stop updating.
 * - `none`: the page cannot color this bar.
 * - `unknown`: decided by an app or browser this library cannot identify.
 */
export type Control = 'live' | 'initial' | 'none' | 'unknown';

export type Mechanism = 'fixed-strip' | 'theme-color' | 'root-background' | null;

export interface EdgeSupport {
  control: Control;
  via: Mechanism;
}

export interface Support {
  browser: 'safari' | 'chrome' | 'edge' | 'samsung' | 'firefox' | 'opera' | 'other';
  engine: 'webkit' | 'chromium' | 'gecko' | 'unknown';
  platform: 'ios' | 'ipados' | 'macos' | 'android' | 'desktop' | 'unknown';
  /** Safari's major version when it says so, otherwise `null`. */
  version: number | null;
  /** Running as an installed app. */
  standalone: boolean;
  top: EdgeSupport;
  bottom: EdgeSupport;
  /** True when the two bars can hold different colors. */
  independent: boolean;
  /** Plain-language limits that apply here. */
  notes: string[];
}

export interface SourceContext {
  edge: Edge;
  element: Element;
  /** Viewport coordinates of the read. */
  x: number;
  y: number;
}

/** Return any CSS color, or `null` to fall back to normal detection. */
export type SourceFn = (context: SourceContext) => string | null | undefined;

export interface HuebarEvents {
  /** A target color changed. Fires once per change, before the transition. */
  change: HuebarState;
  /** Colors were written. Fires on every frame of a transition. */
  paint: { top: string; bottom: string };
  /** Toolbar, safe-area, or keyboard geometry changed. */
  viewport: ViewportState;
}

export interface Huebar {
  /** Hold colors. Pass `'auto'` or `null` for an edge to release it. */
  set(colors: BarColors, transition?: TransitionOptions | number | false): void;
  /** Release every edge, or one, back to detection. */
  auto(edge?: Edge): void;
  /**
   * Put a temporary color above everything else, for menus and sheets.
   * Returns a function that removes it. Layers can be removed in any order.
   */
  push(colors: BarColors, transition?: TransitionOptions | number | false): () => void;
  /** Supply the color of an element yourself, for WebGL or masked content. Returns a remover. */
  source(element: Element, fn: SourceFn): () => void;
  /** Read the page now, synchronously. Call straight after a WebGL draw. */
  sample(): void;
  /** Forget cached page colors and read again. Rarely needed. */
  refresh(): void;
  /** Change options at runtime. */
  configure(options: HuebarOptions): void;
  on<K extends keyof HuebarEvents>(type: K, listener: (event: HuebarEvents[K]) => void): () => void;
  readonly state: HuebarState;
  readonly viewport: ViewportState;
  readonly support: Support;
  /** Remove every listener, element and style this instance added. */
  destroy(): void;
}
