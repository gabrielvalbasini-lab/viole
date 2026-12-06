import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 30000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5190',
    geolocation: { latitude: 40.416775, longitude: -3.70379 },
    permissions: ['geolocation'],
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    reducedMotion: 'reduce', // sin animación de entrada; tiene su propia prueba
    serviceWorkers: 'block', // si no, WebKit deja que el service worker salte los simulacros de red
  },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
  ],
  webServer: {
    command: 'node scripts/serve.mjs 5190',
    url: 'http://localhost:5190',
    reuseExistingServer: true,
  },
});
