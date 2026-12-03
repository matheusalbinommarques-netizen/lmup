import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

// Fatia vertical da Serraria: specs em tests/e2e/fatia/ rodam contra o build com
// VITE_CAMP_LAYERS (npm run build:fatia), servido em outra porta. Na CI o build
// existe sempre (job build (24)); localmente, sem ele, esses projetos ficam de fora.
const fatia = !!process.env.CI || existsSync('build-fatia/build/200.html');
const FATIA_URL = 'http://127.0.0.1:4176';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Balance CI duration and browser resources; persistence checks guard navigation races.
  workers: process.env.CI ? 2 : undefined,
  timeout: 45_000,
  use: {
    baseURL: 'http://127.0.0.1:4174',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    channel: process.env.LMU_BROWSER_CHANNEL,
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /fatia\//,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile',
      testIgnore: /fatia\//,
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    ...(fatia
      ? [
          {
            name: 'fatia-desktop',
            testMatch: /fatia\/.*\.spec\.ts/,
            use: { ...devices['Desktop Chrome'], baseURL: FATIA_URL },
          },
          {
            name: 'fatia-mobile',
            testMatch: /fatia\/.*\.spec\.ts/,
            use: {
              baseURL: FATIA_URL,
              viewport: { width: 390, height: 844 },
              isMobile: true,
              hasTouch: true,
            },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: 'npm run serve:build',
      url: 'http://127.0.0.1:4174',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    ...(fatia
      ? [
          {
            command: 'node scripts/fatia-preview.mjs serve',
            url: FATIA_URL,
            reuseExistingServer: false,
            timeout: 30_000,
            env: { LMU_PREVIEW_PORT: '4176' },
          },
        ]
      : []),
  ],
});
