import { defineConfig } from '@playwright/test';

// MV3 extension loading requires a headed Chromium (persistent context +
// --load-extension); see tests/e2e/fixtures.ts. Run serially — parallel workers
// would each spin up their own full browser profile for very little gain at this
// test count.
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    trace: 'retain-on-failure',
  },
});
