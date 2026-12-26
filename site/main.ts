import { createHuebar } from '../src/index.js';
import type { HuebarOptions, Support } from '../src/types.js';
import { Phone } from './phone.js';
import { SCENES } from './scenes.js';

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

// This page uses the library too, so a phone visitor sees their own bars change.
const bar = createHuebar();

// Copy buttons
async function copy(button: HTMLButtonElement, text: string) {
  const label = button.textContent!;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Press Ctrl+C';
  }
  setTimeout(() => (button.textContent = label), 1600);
}
document.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((button) => {
  button.addEventListener('click', () => copy(button, button.dataset.copy!));
});

// What the visitor's own browser allows
function describe(s: Support): string {
  const live = (edge: 'top' | 'bottom') => s[edge].control === 'live' || s[edge].control === 'initial';
  if (s.independent) return 'Your browser supports this. Scroll and watch its own bars change, each on its own.';
  if (live('top')) return 'Your browser lets a page color its top bar. Scroll and watch it change.';
  if (live('bottom')) return 'Your browser lets a page color its bottom bar. Scroll and watch it change.';
  if (s.top.control === 'unknown') return 'This app draws its own bars and may or may not follow the page. The phone shows the effect.';
  return 'Your browser doesn’t let pages color its bars, so the phone shows the effect.';
}
$('#here').textContent = describe(bar.support);

// Phones
const hero = new Phone($('#hero-phone'), 'Demo page with colored sections');
hero.compare(50);
hero.load('sections', true);

const lab = new Phone($('#lab-phone'), 'Interactive demo page');

const tabs = $('#scenes');
function show(id: string, focus = false) {
  const scene = SCENES.find((s) => s.id === id) ?? SCENES[0]!;
  for (const tab of tabs.querySelectorAll('button')) {
    const on = tab.dataset.scene === scene.id;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    if (on && focus) tab.focus();
  }
  $('#scene-panel').setAttribute('aria-labelledby', `tab-${scene.id}`);
  $('#scene-title').textContent = scene.title;
  $('#scene-text').textContent = scene.text;
  $('#scene-code').textContent = scene.code;
  lab.load(scene.id);
}
for (const scene of SCENES) {
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.role = 'tab';
  tab.id = `tab-${scene.id}`;
  tab.dataset.scene = scene.id;
  tab.setAttribute('aria-controls', 'scene-panel');
  tab.textContent = scene.name;
  tab.addEventListener('click', () => show(scene.id));
  tabs.append(tab);
}
tabs.addEventListener('keydown', (event) => {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  event.preventDefault();
  const now = SCENES.findIndex((s) => s.id === (document.activeElement as HTMLElement).dataset.scene);
  show(SCENES[(now + step + SCENES.length) % SCENES.length]!.id, true);
});
show('sections');

// Controls
const form = $<HTMLFormElement>('#controls');
const field = <T extends HTMLElement = HTMLInputElement>(name: string) => form.elements.namedItem(name) as unknown as T;

function apply() {
  const duration = +field('duration').value;
  const easing = field<HTMLSelectElement>('easing').value;
  const space = field<HTMLSelectElement>('space').value;
  const checked = (name: string) => field(name).checked;
  const colors: { top?: string; bottom?: string } = {};
  if (checked('holdTop')) colors.top = field('top').value;
  if (checked('holdBottom')) colors.bottom = field('bottom').value;
  if (checked('clearBottom')) colors.bottom = 'transparent';

  $('#duration-out').textContent = `${duration} ms`;
  lab.configure(
    {
      auto: checked('auto'),
      media: checked('media'),
      stripFeather: checked('show') ? 12 : 0,
      transition: { duration, easing, space } as HuebarOptions['transition'],
    },
    colors,
  );

  // Show only what differs from the defaults.
  const lines: string[] = [];
  if (!checked('auto')) lines.push('auto: false');
  if (!checked('media')) lines.push('media: false');
  if (checked('show')) lines.push('stripFeather: 12');
  const held = Object.entries(colors).map(([edge, color]) => `${edge}: '${color}'`);
  if (held.length) lines.push(`colors: { ${held.join(', ')} }`);
  const motion: string[] = [];
  if (duration !== 240) motion.push(`duration: ${duration}`);
  if (easing !== 'ease-out') motion.push(`easing: '${easing}'`);
  if (space !== 'oklab') motion.push(`space: '${space}'`);
  if (motion.length) lines.push(`transition: { ${motion.join(', ')} }`);
  const options = lines.length ? `{\n${lines.map((line) => `  ${line},\n`).join('')}}` : '';
  $('#config-code').textContent = `import { createHuebar } from 'huebar'\n\nconst bar = createHuebar(${options})`;
}
form.addEventListener('input', (event) => {
  // Choosing a color means wanting to see it.
  const name = (event.target as HTMLInputElement).name;
  if (name === 'top') field('holdTop').checked = true;
  if (name === 'bottom') field('holdBottom').checked = true;
  // One bar can't be both.
  if (name === 'clearBottom') field('holdBottom').checked = false;
  if (name === 'bottom' || name === 'holdBottom') field('clearBottom').checked = false;
  apply();
});
form.addEventListener('reset', () => setTimeout(apply));
form.addEventListener('submit', (event) => event.preventDefault());
$('#copy-config').addEventListener('click', (event) => copy(event.currentTarget as HTMLButtonElement, $('#config-code').textContent!));
apply();

// Support table
type Cell = ['yes' | 'no' | 'part', string];
const YES: Cell = ['yes', 'Live'];
const NO: Cell = ['no', 'No'];
const { browser, platform, version, standalone, engine } = bar.support;
const safari = (os: string) => browser === 'safari' && platform === os && (version ?? 0) >= 26 && !standalone;
const ROWS: { name: string; top: Cell; bottom: Cell; how: string; you: boolean }[] = [
  { name: 'Safari 26+, iPhone', top: YES, bottom: YES, how: 'Fixed strips. Safari blends the color with Liquid Glass, so it’s a close tint.', you: safari('ios') },
  { name: 'Safari 27, iPhone Duo', top: ['yes', 'Side bar when closed'], bottom: ['part', 'Closed only'], how: 'Closed, the clock and buttons sit beside the page, and that bar follows it too. Open, there is one bar on top.', you: false },
  { name: 'Safari 26+, iPhone on its side', top: YES, bottom: YES, how: 'The empty space left and right of the page follows it too.', you: false },
  { name: 'Safari 26+, iPad', top: ['part', 'Until first scroll'], bottom: ['no', 'No bar'], how: 'Fixed strips. WebKit locks the top color after the visitor scrolls or taps.', you: safari('ipados') },
  { name: 'Safari 26+, Mac', top: ['part', 'Until first scroll'], bottom: ['no', 'No bar'], how: 'Same lock as iPad.', you: safari('macos') },
  { name: 'Safari 15 to 18', top: YES, bottom: ['no', 'Not separately'], how: 'theme-color, one color for the browser.', you: browser === 'safari' && !!version && version < 26 && !standalone },
  { name: 'Chrome, Android phone', top: ['part', 'Light mode only'], bottom: YES, how: 'theme-color for the top, except near-white. The page’s root background for the system bar below.', you: engine === 'chromium' && platform === 'android' && browser === 'chrome' && !standalone },
  { name: 'Samsung Internet', top: YES, bottom: ['part', 'Unconfirmed'], how: 'theme-color.', you: browser === 'samsung' },
  { name: 'Installed app, Android or desktop', top: YES, bottom: ['part', 'Android only'], how: 'theme-color overrides the manifest’s color while the app is open.', you: standalone && engine === 'chromium' },
  { name: 'Home Screen app, iOS 26+', top: ['part', 'Status bar area'], bottom: ['no', 'No bar'], how: 'The area behind the clock follows the top strip.', you: standalone && engine === 'webkit' && platform !== 'macos' },
  { name: 'Firefox', top: NO, bottom: NO, how: 'No page control on any platform.', you: engine === 'gecko' },
  { name: 'Chrome and Edge, desktop tab', top: NO, bottom: NO, how: 'No page control in tabs.', you: engine === 'chromium' && platform !== 'android' && !standalone },
];
$('#support-rows').innerHTML = ROWS.map(
  (row) => `<tr${row.you ? ' class="you"' : ''}><th scope="row">${row.name}${row.you ? '<span>You’re here</span>' : ''}</th>
    <td><span class="${row.top[0]}">${row.top[1]}</span></td><td><span class="${row.bottom[0]}">${row.bottom[1]}</span></td><td>${row.how}</td></tr>`,
).join('');
