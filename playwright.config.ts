import { defineConfig, devices } from '@playwright/test';

const chromium = { name: 'chromium', use: devices['Desktop Chrome'] };
const android = { name: 'android', use: devices['Pixel 7'], testMatch: /android|detection/ };
// Firefox and WebKit run in CI, where their builds are installed.
const others = [
  { name: 'firefox', use: devices['Desktop Firefox'] },
  { name: 'webkit', use: devices['iPhone 15'] },
];

export default defineConfig({
  testDir: 'test/browser',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  expect: { timeout: 3000 },
  use: { trace: 'off' },
  projects: process.env.CI ? [chromium, android, ...others] : [chromium, android],
});
