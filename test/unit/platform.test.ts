import { describe, expect, it } from 'vitest';
import { describeSupport } from '../../src/platform.js';

const UA = {
  iphone26: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1',
  iphone17: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1',
  mac26: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  firefox: 'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
};

const describeUA = (userAgent: string, extra: object = {}) =>
  describeSupport({
    userAgent,
    maxTouchPoints: 0,
    standalone: false,
    dark: false,
    screen: 390,
    appleWebKit: /iPhone|Version\/\d+.*Safari\/605/.test(userAgent),
    ...extra,
  });

describe('describeSupport', () => {
  it('gives Safari 26 on iPhone two live bars', () => {
    const s = describeUA(UA.iphone26);
    expect(s).toMatchObject({ browser: 'safari', platform: 'ios', version: 26, independent: true });
    expect(s.top).toEqual({ control: 'live', via: 'fixed-strip' });
  });
  it('limits Safari 17 to theme-color', () => {
    const s = describeUA(UA.iphone17);
    expect(s.top.via).toBe('theme-color');
    expect(s).toMatchObject({ independent: false, bottom: { control: 'none' } });
  });
  it('reports the locked top color on iPad and Mac', () => {
    expect(describeUA(UA.mac26)).toMatchObject({ platform: 'macos', top: { control: 'initial' }, bottom: { control: 'none' } });
    expect(describeUA(UA.mac26, { maxTouchPoints: 5 })).toMatchObject({ platform: 'ipados', top: { control: 'initial' }, bottom: { control: 'live' } });
  });
  it('does not guess about other iOS browsers', () => {
    expect(describeUA(UA.iphoneChrome)).toMatchObject({ browser: 'chrome', engine: 'webkit', top: { control: 'unknown' } });
  });
  it('knows a Home Screen app has no bars', () => {
    expect(describeUA(UA.iphone26, { standalone: true }).top.control).toBe('none');
  });
  it('separates the two Chrome on Android mechanisms', () => {
    const s = describeUA(UA.android);
    expect([s.top.via, s.bottom.via, s.independent]).toEqual(['theme-color', 'root-background', true]);
  });
  it('drops theme-color on Android in dark mode and on tablets, except installed', () => {
    expect(describeUA(UA.android, { dark: true }).top.control).toBe('none');
    expect(describeUA(UA.android, { screen: 800 }).top.control).toBe('none');
    expect(describeUA(UA.android, { dark: true, standalone: true }).top.control).toBe('live');
  });
  it('covers the rest', () => {
    expect(describeUA(UA.samsung)).toMatchObject({ browser: 'samsung', bottom: { control: 'unknown' } });
    expect(describeUA(UA.desktop).top.control).toBe('none');
    expect(describeUA(UA.desktop, { standalone: true }).top.control).toBe('live');
    expect(describeUA(UA.firefox)).toMatchObject({ engine: 'gecko', top: { control: 'none' } });
  });
});
