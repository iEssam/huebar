export interface Scene {
  id: string;
  name: string;
  title: string;
  text: string;
  code: string;
}

export const SCENES: Scene[] = [
  {
    id: 'sections',
    name: 'Sections',
    title: 'Each bar follows its own edge',
    text: 'Scroll the phone. The top bar matches the section under it while the bottom bar already shows the next one.',
    code: `createHuebar()`,
  },
  {
    id: 'gradient',
    name: 'Gradient',
    title: 'Gradients are read at the exact point',
    text: 'Linear, radial and conic gradients are calculated from their CSS, so a long sky shifts smoothly as it scrolls.',
    code: `/* Nothing to configure */
.sky { background: linear-gradient(…) }`,
  },
  {
    id: 'backdrop',
    name: 'Backdrop',
    title: 'Fixed backdrops are found on their own',
    text: 'This gradient is a fixed body::before that stays put while cards pass over it. Each bar takes the gradient’s own end, until a card covers it.',
    code: `/* Nothing to configure */
body::before {
  content: ''; position: fixed; inset: 0;
  z-index: -1; background: linear-gradient(…);
}`,
  },
  {
    id: 'glow',
    name: 'Click-through',
    title: 'Layers that ignore the pointer count too',
    text: 'Decorative backgrounds often set pointer-events: none, which hides them from hit tests. Huebar looks for them, in paint order. Swap this one and the bars follow.',
    code: `.glow {
  position: fixed; inset: 0;
  pointer-events: none;
}`,
  },
  {
    id: 'pull',
    name: 'Page end',
    title: 'Pull past the end and the color holds',
    text: 'Safari on iPhone shows bare background when someone pulls past the last line. Huebar fills it with the bottom color and leaves the page alone. This pull is drawn; on an iPhone, try the real one at the end of this site.',
    code: `// On by default on iPhone and iPad. To turn it off:
createHuebar({ overscroll: false })`,
  },
  {
    id: 'modal',
    name: 'Modal',
    title: 'A sheet can own the bottom bar',
    text: 'Open the sheet. The top bar takes the dimmed page and the bottom bar takes the sheet. Close it and both return.',
    code: `// Native <dialog> and popovers just work.
// For custom overlays:
const release = bar.push({ bottom: '#fff' })
closeButton.onclick = release`,
  },
  {
    id: 'article',
    name: 'See-through',
    title: 'Or let the page show through',
    text: 'Mark an area transparent and the bar has no color of its own there. The header still colors the top bar, while text and pictures pass behind the address.',
    code: `<main data-huebar-bottom="transparent">

// Or from code
bar.set({ bottom: 'transparent' })`,
  },
  {
    id: 'duo',
    name: 'iPhone Duo',
    title: 'Closed or open, every bar follows',
    text: 'Closed, the clock and buttons sit beside the page, and that bar takes the color covering most of its side. Open the phone and it becomes one bar on top.',
    code: `// Nothing to configure. To set it yourself:
bar.set({ right: '#123a2e' })`,
  },
  {
    id: 'theme',
    name: 'Dark mode',
    title: 'Themes, including the transition',
    text: 'Switch the theme. Class changes, CSS variables, system settings and CSS transitions are all followed.',
    code: `document.documentElement
  .classList.toggle('dark')`,
  },
  {
    id: 'routes',
    name: 'Routes',
    title: 'Client-side navigation',
    text: 'Move between pages. New content is noticed when it appears, so no router plugin is needed.',
    code: `// Works with any router.
router.push('/journal')`,
  },
  {
    id: 'canvas',
    name: 'Canvas',
    title: 'Pixels from a 2D canvas',
    text: 'When a canvas reaches the edge, a few of its pixels are read about eight times a second.',
    code: `createHuebar({ mediaInterval: 120 })`,
  },
  {
    id: 'webgl',
    name: 'WebGL',
    title: 'WebGL needs one line',
    text: 'A WebGL frame is cleared once it’s shown. Call sample() right after drawing, or supply the color yourself.',
    code: `renderer.render(scene, camera)
if (frame % 8 === 0) bar.sample()

// Or skip the pixels entirely
bar.source(canvas, ({ edge }) => sky[edge])`,
  },
  {
    id: 'toolbar',
    name: 'Toolbars',
    title: 'Collapsing bars and safe areas',
    text: 'Scroll down to shrink the bar. The pinned player follows the visible height and never hides behind it.',
    code: `.player {
  position: fixed;
  bottom: var(--huebar-safe-bottom);
}
.panel { height: var(--huebar-height) }`,
  },
  {
    id: 'light',
    name: 'Light edition',
    title: 'About 8 kB for simpler sites',
    text: 'This page runs the light edition. It follows sections, gradients, backdrops and themes. Modals, media, transparency and events need the full one, which has the same method names.',
    code: `import { createHuebar } from 'huebar/light'

createHuebar()`,
  },
  {
    id: 'tailwind',
    name: 'Tailwind',
    title: 'Set bars with utility classes',
    text: 'The plugin works with Tailwind 3 and 4. Here one section holds both bars on indigo, and the last one sets only the bottom.',
    code: `@plugin "huebar/tailwind";

<section class="huebar-indigo-950">
<footer class="huebar-bottom-rose-500
  dark:huebar-black">`,
  },
];
