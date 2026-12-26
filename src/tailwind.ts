import type { Edge } from './types.js';

type Rules = Record<string, string>;

/** The parts of Tailwind's plugin API used here, the same in versions 3 and 4. */
interface PluginAPI {
  addUtilities(utilities: Record<string, Rules>): void;
  matchUtilities(
    utilities: Record<string, (value: string) => Rules>,
    options: { values: Record<string, string>; type: string[] },
  ): void;
  theme(path: string): unknown;
}

const EDGES: readonly Edge[] = ['top', 'bottom', 'left', 'right'];

/** `{ red: { 500: … } }` becomes `{ 'red-500': … }`, as Tailwind names colors. */
function flatten(colors: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries((colors ?? {}) as Record<string, unknown>)) {
    // Tailwind 4 keeps its own notes under names like __CSS_VALUES__.
    if (name.startsWith('__')) continue;
    const key = name === 'DEFAULT' ? prefix : prefix ? `${prefix}-${name}` : name;
    if (value && typeof value === 'object') Object.assign(out, flatten(value, key));
    else out[key] = value as string;
  }
  return out;
}

const safe = (side: string) => `var(--huebar-safe-${side}, env(safe-area-inset-${side}, 0px))`;

/**
 * Tailwind CSS plugin for versions 3 and 4.
 *
 * `huebar-red-500`, `huebar-top-red-500`, `huebar-[#123456]`, `huebar-transparent`,
 * `huebar-ignore` and `huebar-auto` do what the `data-huebar` attributes do, and
 * work with variants such as `dark:`.
 */
const plugin = {
  handler({ addUtilities, matchUtilities, theme }: PluginAPI) {
    const use = (edges: readonly Edge[], value: string): Rules =>
      Object.fromEntries(edges.map((edge) => [`--huebar-use-${edge}`, value]));
    const options = { values: flatten(theme('colors')), type: ['color', 'any'] };
    // The general utility comes first, so one edge can override it.
    const names: [string, readonly Edge[]][] = [['huebar', EDGES], ...EDGES.map((edge): [string, Edge[]] => [`huebar-${edge}`, [edge]])];
    for (const [name, edges] of names) {
      matchUtilities({ [name]: (value) => use(edges, value) }, options);
      addUtilities({ [`.${name}-ignore`]: use(edges, 'ignore'), [`.${name}-auto`]: use(edges, 'auto') });
    }
  },
  config: {
    theme: {
      extend: {
        colors: {
          'huebar-top': 'var(--huebar-top)',
          'huebar-top-text': 'var(--huebar-top-text)',
          'huebar-bottom': 'var(--huebar-bottom)',
          'huebar-bottom-text': 'var(--huebar-bottom-text)',
        },
        spacing: {
          'huebar-screen': 'var(--huebar-height, 100dvh)',
          'huebar-keyboard': 'var(--huebar-keyboard, 0px)',
          ...Object.fromEntries(EDGES.map((side) => [`huebar-safe-${side}`, safe(side)])),
        },
      },
    },
  },
};

export default plugin;
