import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __LIGHT__: 'false' },
  test: { include: ['test/unit/**/*.test.ts'] },
});
