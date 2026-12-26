import { createHuebar } from './light.js';
import type { LightHuebar } from './light.js';

const page = (typeof window === 'undefined' ? {} : window) as unknown as { huebar?: LightHuebar };

/** Import for its side effect: starts the light edition on `window.huebar`. */
export const huebar: LightHuebar = (page.huebar ??= createHuebar());
