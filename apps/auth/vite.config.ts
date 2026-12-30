import { defineConfig } from "vite-plus";

/**
 * Runtime/test config for @futrob/auth.
 * Quality (fmt/lint/check) is owned by the repo-root vite.config.ts.
 */
export default defineConfig({
  test: {
    // Vitest v4 compatibility: preserve mock call history.
    // Remove after tests no longer rely on calls from setup or earlier tests.
    // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
    // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
    clearMocks: false,
    name: "auth",
    environment: "node",
    include: ["src/**/*.{test,spec}.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
