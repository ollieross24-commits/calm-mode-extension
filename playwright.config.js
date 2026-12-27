import { defineConfig } from '@playwright/test';

export default defineConfig({ testDir: 'test/e2e', outputDir: 'test-results', workers: 2 });
