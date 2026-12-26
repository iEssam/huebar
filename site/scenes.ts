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
];
