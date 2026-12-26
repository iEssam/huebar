import type { EdgeSupport, Support } from './types.js';

interface PlatformInput {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  dark: boolean;
  /** `CSS.supports('font', '-apple-system-body')`: true only in Apple's WebKit. */
  appleWebKit: boolean;
  /** Shortest screen side in CSS px. */
  screen: number;
}

const NONE: EdgeSupport = { control: 'none', via: null };
const UNKNOWN: EdgeSupport = { control: 'unknown', via: null };

/**
 * Describe what this browser lets a page color. It is a best-effort report
 * for UI and logging. Painting never depends on it beyond the engine family.
 */
export function describeSupport(input: PlatformInput): Support {
  const ua = input.userAgent;
  const touchMac = /Macintosh/.test(ua) && input.maxTouchPoints > 1;
  const platform: Support['platform'] = /iPad/.test(ua) || touchMac
    ? 'ipados'
    : /iPhone|iPod/.test(ua)
      ? 'ios'
      : /Android/.test(ua)
        ? 'android'
        : /Macintosh/.test(ua)
          ? 'macos'
          : /Windows|Linux|CrOS/.test(ua)
            ? 'desktop'
            : 'unknown';

  const engine: Support['engine'] = input.appleWebKit
    ? 'webkit'
    : /Chrom(?:e|ium)\//.test(ua)
      ? 'chromium'
      : /Firefox\//.test(ua)
        ? 'gecko'
        : /AppleWebKit\//.test(ua)
          ? 'webkit'
          : 'unknown';

  const browser: Support['browser'] = /SamsungBrowser/.test(ua)
    ? 'samsung'
    : /Edg(?:e|A|iOS)?\//.test(ua)
      ? 'edge'
      : /OPR\/|OPT\/|OPX\//.test(ua)
        ? 'opera'
        : /Firefox\/|FxiOS\//.test(ua)
          ? 'firefox'
          : /Chrome\/|CriOS\//.test(ua)
            ? 'chrome'
            : engine === 'webkit' && /Version\/\d+/.test(ua)
              ? 'safari'
              : 'other';

  const { standalone } = input;
  const base = { browser, engine, platform, standalone, version: null as number | null };
  const done = (top: EdgeSupport, bottom: EdgeSupport, notes: string[]): Support => ({
    ...base,
    top,
    bottom,
    independent: top.control !== 'none' && top.control !== 'unknown' && bottom.control !== 'none' && bottom.control !== 'unknown',
    notes,
  });

  if (engine === 'webkit') {
    const mobile = platform === 'ios' || platform === 'ipados';
    if (mobile && standalone) {
      return done(NONE, NONE, [
        'A Home Screen app has no browser bars. Its status bar style is fixed at launch by apple-mobile-web-app-status-bar-style.',
      ]);
    }
    if (browser !== 'safari') {
      return done(UNKNOWN, UNKNOWN, [
        'This browser or app draws its own bars around a WebKit view and decides whether to follow the page.',
      ]);
    }
    const version = +(/Version\/(\d+)/.exec(ua)?.[1] ?? 0) || null;
    base.version = version;
    if (version && version < 15) {
      return done(NONE, NONE, ['Safari before 15 has no page-controlled bar color.']);
    }
    if (version && version < 26) {
      return done({ control: 'live', via: 'theme-color' }, NONE, [
        'Safari 15 to 18 takes one color, from theme-color. The bottom bar cannot be set separately.',
        'Safari ignores theme-color values that make its own controls hard to read.',
      ]);
    }
    const strip = (control: 'live' | 'initial'): EdgeSupport => ({ control, via: 'fixed-strip' });
    if (platform === 'ios') {
      return done(strip('live'), strip('live'), [
        'Safari 26 ignores theme-color and reads a fixed element at each edge. It blends the result with Liquid Glass, so expect a tint and not an exact match.',
      ]);
    }
    return done(strip('initial'), platform === 'macos' ? NONE : strip('live'), [
      'On iPad and Mac, WebKit stops updating the top color once the visitor has scrolled or interacted.',
    ]);
  }

  if (engine === 'chromium' && platform === 'android') {
    const tablet = input.screen >= 600;
    const notes: string[] = [];
    let top: EdgeSupport = { control: 'live', via: 'theme-color' };
    if (browser === 'samsung') {
      return done(top, UNKNOWN, ['Samsung Internet supports theme-color. Its dark mode and bottom bar are not documented.']);
    }
    if (!standalone && tablet) {
      top = NONE;
      notes.push('Chrome on Android tablets does not apply theme-color in tabs.');
    } else if (!standalone && input.dark) {
      top = NONE;
      notes.push('Chrome on Android ignores theme-color in tabs while the system uses dark mode.');
    }
    if (!standalone && top.control === 'live') {
      notes.push('Chrome tabs also ignore theme-color values lighter than 94%, including white.');
    }
    notes.push(
      'The system navigation bar follows the page background, not theme-color.',
      'Incognito tabs, pages with certificate errors, and a bottom-positioned address bar change these rules.',
    );
    return done(top, { control: 'live', via: 'root-background' }, notes);
  }

  if (engine === 'chromium' && standalone) {
    return done({ control: 'live', via: 'theme-color' }, NONE, [
      'An installed app applies theme-color to its title bar. There is no bottom bar.',
    ]);
  }

  return done(NONE, NONE, [
    engine === 'gecko'
      ? 'Firefox does not let pages color its interface.'
      : 'Desktop browsers do not let pages in a tab color their interface. Installed apps can color the title bar.',
  ]);
}

export const isStandalone = () =>
  matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function detectSupport(): Support {
  return describeSupport({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints || 0,
    standalone: isStandalone(),
    dark: matchMedia('(prefers-color-scheme: dark)').matches,
    appleWebKit: typeof CSS !== 'undefined' && CSS.supports('font', '-apple-system-body'),
    screen: Math.min(screen.width, screen.height),
  });
}
