const path = require('node:path');
const { defineConfig } = require('@playwright/test');

const port = 8123;
module.exports = defineConfig({
  testMatch: '*.spec.cjs',
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:' + port,
    browserName: 'chromium',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node scripts/serve-demo.cjs',
    cwd: path.join(__dirname, '../..'),
    env: { PORT: String(port) },
    url: 'http://127.0.0.1:' + port,
  },
});
