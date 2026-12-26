import { createHuebar } from './huebar.js';
import type { Huebar } from './types.js';

declare global {
  interface Window {
    huebar?: Huebar;
  }
}

/** Import for its side effect: starts with default options on `window.huebar`. */
export const huebar: Huebar =
  (typeof window !== 'undefined' && window.huebar) || createHuebar();

if (typeof window !== 'undefined') window.huebar = huebar;
