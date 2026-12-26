import type { Edge } from './types.js';

export const EDGES: readonly Edge[] = ['top', 'bottom', 'left', 'right'];

/** Whether an edge runs down the side of the page. */
export const beside = (edge: Edge) => edge === 'left' || edge === 'right';

/** Marks every element this library adds, so it never reads or reacts to itself. */
export const UI = 'data-huebar-ui';

export const isOurs = (el: Element) => !!el.closest(`[${UI}]`);

export const css = (el: HTMLElement, styles: Record<string, string>) => {
  for (const name in styles) el.style.setProperty(name, styles[name]!, 'important');
};
