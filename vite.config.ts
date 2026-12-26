import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "vite-plus/test/browser-playwright";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, defineProject } from "vite-plus";
import { WeightedShardSequencer } from "./tools/vitest/weighted-shard-sequencer.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));

/** Storybook component tests (stories as tests) running in a real browser. */
function storybookVitestProject() {
  return defineProject({
    plugins: [
      storybookTest({
        configDir: resolve(repoRoot, ".storybook"),
        // Stories tagged "vitest-skip" are reported as skipped, not silently excluded.
        tags: { skip: ["vitest-skip"] },
      }),
    ],
    test: {
      name: "storybook",
      // Lazy chart chunks and Base UI enter frames need more than the 5s default.
      testTimeout: 20_000,
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: "chromium" }],
      },
    },
  });
}

/**
 * Root Vite+ config — monorepo quality tooling.
 * App runtime (TanStack Start / Cloudflare) lives in apps/web/vite.config.ts.
 * @see https://viteplus.dev/guide/monorepo
 */
export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    singleQuote: false,
    semi: true,
    ignorePatterns: [
      "**/routeTree.gen.ts",
      "**/openapi/*.yaml",
      "**/openapi/*.json",
      ".agent/**",
      ".agents/**",
      ".claude/**",
      ".codex/**",
      ".continue/**",
      ".cursor/**",
      ".gemini/**",
      ".opencode/**",
      ".pi/**",
      ".roo/**",
      ".windsurf/**",
      "tools/oxlint/anti-slop/**",
    ],
  },
  lint: {
    jsPlugins: [
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin",
      },
      {
        name: "anti-slop",
        specifier: "./tools/oxlint/anti-slop/index.ts",
      },
      {
        name: "futrob",
        specifier: "./tools/oxlint/futrob/index.ts",
      },
      {
        name: "react-you-might-not-need-an-effect",
        specifier: "eslint-plugin-react-you-might-not-need-an-effect",
      },
    ],
    plugins: ["typescript", "import"],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    ignorePatterns: [
      "**/routeTree.gen.ts",
      // Size budget applies to production code only; test/story suites grow freely.
      // Test discipline (skip/timeout/retry/only) is linted by `npm run lint:tests`.
      "**/*.test.ts",
      "**/*.test.tsx",
      "**/*.stories.tsx",
      // Generated / pure-data files — exempt from size limits permanently.
      "apps/web/src/shared/presentation/i18n/catalogs.ts",
      "apps/web/src/shared/presentation/i18n/catalog.es.ts",
      "apps/web/src/shared/presentation/i18n/catalog.en.ts",
      ".agent/**",
      ".agents/**",
      ".claude/**",
      ".codex/**",
      ".continue/**",
      ".cursor/**",
      ".gemini/**",
      ".opencode/**",
      ".pi/**",
      ".roo/**",
      ".windsurf/**",
      "tools/oxlint/anti-slop/**",
    ],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
      "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
      "anti-slop/no-chained-type-assertions": "error",
      "anti-slop/no-conditional-empty-object-spread": "error",
      "anti-slop/no-known-value-widening": "error",
      "anti-slop/no-module-mocking": "error",
      "anti-slop/no-object-parameters": "error",
      "anti-slop/no-reflect-apply": "error",
      "anti-slop/no-reflect-get": "error",
      "anti-slop/no-runtime-typeof": "error",
      "anti-slop/no-shape-in-symbol-names": "error",
      "anti-slop/no-unknown-parameters": "error",
      "anti-slop/no-unknown-returns": "error",
      "anti-slop/no-unknown-type-aliases": "error",
      "anti-slop/no-unsafe-dictionary-type": "error",
      "anti-slop/no-widen-then-assert": "error",
      "anti-slop/require-safety-comment-for-type-assertion": "error",
      "typescript/switch-exhaustiveness-check": "error",
      "typescript/no-floating-promises": "error",
      "typescript/await-thenable": "error",
      "typescript/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      "import/no-duplicates": "error",
      "typescript/no-restricted-types": [
        "error",
        {
          types: {
            any: "Use unknown and parse or match at boundaries instead of any.",
          },
        },
      ],
      "futrob/no-unparsed-json-boundary": "error",
      "futrob/no-cross-module-adapter-import": "error",
      "futrob/bc-dependency-graph": "error",
    },
    overrides: [
      {
        // The logger package is the sanctioned console sink for the whole repo.
        files: ["packages/logger/**"],
        plugins: ["typescript", "import"],
        rules: {
          "no-console": "off",
        },
      },
      {
        files: ["apps/web/**", "packages/ui/**"],
        plugins: ["typescript", "react", "jsx-a11y", "import"],
        env: {
          browser: true,
        },
        rules: {
          "react/self-closing-comp": "error",
          "react/set-state-in-effect": "error",
          "jsx-a11y/label-has-associated-control": [
            "error",
            { controlComponents: ["Switch", "Checkbox"] },
          ],
          "jsx-a11y/alt-text": "error",
          "react/button-has-type": "error",
          "jsx-a11y/no-autofocus": "error",
          "futrob/no-raw-use-effect": "error",
          "react-you-might-not-need-an-effect/no-derived-state": "error",
          "react-you-might-not-need-an-effect/no-chain-state-updates": "error",
          "react-you-might-not-need-an-effect/no-event-handler": "error",
          "react-you-might-not-need-an-effect/no-adjust-state-on-prop-change": "error",
          "react-you-might-not-need-an-effect/no-reset-all-state-on-prop-change": "error",
          "react-you-might-not-need-an-effect/no-pass-live-state-to-parent": "error",
          "react-you-might-not-need-an-effect/no-pass-data-to-parent": "error",
          "react-you-might-not-need-an-effect/no-external-store-subscription": "error",
          "react-you-might-not-need-an-effect/no-initialize-state": "error",
        },
      },
      {
        files: ["apps/mobile/**"],
        plugins: ["typescript", "react", "import"],
        rules: {
          "react/set-state-in-effect": "error",
          "futrob/no-raw-use-effect": "error",
          "react-you-might-not-need-an-effect/no-derived-state": "error",
          "react-you-might-not-need-an-effect/no-chain-state-updates": "error",
          "react-you-might-not-need-an-effect/no-event-handler": "error",
          "react-you-might-not-need-an-effect/no-adjust-state-on-prop-change": "error",
          "react-you-might-not-need-an-effect/no-reset-all-state-on-prop-change": "error",
          "react-you-might-not-need-an-effect/no-pass-live-state-to-parent": "error",
          "react-you-might-not-need-an-effect/no-pass-data-to-parent": "error",
          "react-you-might-not-need-an-effect/no-external-store-subscription": "error",
          "react-you-might-not-need-an-effect/no-initialize-state": "error",
        },
      },
      {
        files: ["packages/*/src/domain/**", "packages/*/src/application/**"],
        plugins: ["typescript", "import"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [
                {
                  name: "react",
                  message: "Domain/application must not import React.",
                },
                {
                  name: "react-dom",
                  message: "Domain/application must not import React DOM.",
                },
                {
                  name: "zod",
                  message: "Domain/application must not import Zod — parse in adapters or server.",
                },
                {
                  name: "@tanstack/react-router",
                  message: "Domain/application must not import TanStack Router.",
                },
                {
                  name: "@tanstack/react-query",
                  message: "Domain/application must not import TanStack Query.",
                },
                {
                  name: "@sentry/react",
                  message: "Domain/application must not import Sentry React bindings.",
                },
                {
                  name: "@sentry/node",
                  message: "Domain/application must not import Sentry Node bindings.",
                },
                {
                  name: "@sentry/cloudflare",
                  message: "Domain/application must not import Sentry Cloudflare bindings.",
                },
                {
                  name: "@sentry/react-native",
                  message: "Domain/application must not import Sentry React Native bindings.",
                },
                {
                  name: "pg",
                  message: "Domain/application must not import Postgres clients.",
                },
                {
                  name: "postgres",
                  message: "Domain/application must not import Postgres clients.",
                },
                {
                  name: "hono",
                  message: "Domain/application must not import Hono.",
                },
                {
                  name: "wrangler",
                  message: "Domain/application must not import Wrangler.",
                },
                {
                  name: "@futrob/sdk",
                  message: "Domain/application must not import the product SDK.",
                },
                {
                  name: "@futrob/api-contracts",
                  message: "Domain/application must not import wire contracts.",
                },
                {
                  name: "@futrob/ui",
                  message: "Domain/application must not import UI primitives.",
                },
                {
                  name: "@futrob/ui-tokens",
                  message: "Domain/application must not import UI tokens.",
                },
                {
                  name: "@futrob/logger",
                  message:
                    "Domain/application must not import the logger; logging belongs at app boundaries.",
                },
              ],
              patterns: [
                {
                  group: ["**/apps/web/**", "**/apps/api/**"],
                  message: "BC packages must not import app-layer modules.",
                },
                {
                  regex: "^(node:|cloudflare:)",
                  message: "Domain/application must not import Node or Cloudflare runtimes.",
                },
                {
                  group: ["@hono/*", "@cloudflare/*"],
                  message: "Domain/application must not import Hono or Cloudflare packages.",
                },
              ],
            },
          ],
          "futrob/prefer-tagged-error": "error",
        },
      },
      {
        // CLI is a Node playground — console output is intentional.
        files: ["apps/cli/**"],
        env: {
          node: true,
        },
        rules: {
          "no-console": "off",
        },
      },
      {
        // apps/api is a Node HTTP server — startup logging is intentional.
        files: ["apps/api/**"],
        env: {
          node: true,
        },
        rules: {
          "no-console": "off",
        },
      },
      {
        // OpenAPI generator is a Node CLI script — console output is intentional.
        files: ["packages/api-contracts/scripts/**"],
        env: {
          node: true,
        },
        rules: {
          "no-console": "off",
        },
      },
      {
        files: ["**/*.d.ts"],
        rules: {
          "typescript/consistent-type-imports": "off",
        },
      },
      {
        files: ["**/*.{test,spec}.{ts,tsx}"],
        plugins: ["typescript", "vitest", "import"],
        rules: {
          "@typescript-eslint/no-explicit-any": "off",
          "typescript/no-restricted-types": "off",
          "typescript/consistent-type-imports": [
            "error",
            {
              prefer: "type-imports",
              fixStyle: "separate-type-imports",
              disallowTypeAnnotations: false,
            },
          ],
          "vitest/no-disabled-tests": "error",
          "vitest/no-focused-tests": "error",
          "vitest/expect-expect": ["error", { assertFunctionNames: ["expect", "runCase"] }],
          "futrob/prefer-tagged-error": "off",
          "futrob/no-cross-module-adapter-import": "off",
          "futrob/bc-dependency-graph": "off",
        },
      },
    ],
  },
  test: {
    // Vitest v4 compatibility: preserve mock call history.
    // Remove after tests no longer rely on calls from setup or earlier tests.
    // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
    // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
    clearMocks: false,
    // Vitest v4 compatibility: keep separate Vite servers for inline projects.
    // Remove when plugins and config hooks can run once for shared projects.
    // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
    // https://vitest.dev/guide/migration/#inline-projects-share-the-vite-server-by-default
    sharedViteServer: false,
    // CI splits the suite with `--shard`; balance the shards by recorded file time.
    sequence: { sequencer: WeightedShardSequencer },
    // Per-workspace Vite configs own aliases (e.g. apps/web `@/` → src).
    projects: [
      "apps/web",
      "apps/api",
      {
        // Vitest v4 compatibility: keep this inline project independent of the root config.
        // Remove to inherit root options, including plugins and setup files.
        // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
        // https://vitest.dev/guide/migration/#inline-projects-inherit-the-root-config-by-default
        extends: false,
        test: {
          // Vitest v4 compatibility: preserve mock call history.
          // Remove after tests no longer rely on calls from setup or earlier tests.
          // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
          // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
          clearMocks: false,
          name: "cli",
          root: "apps/cli",
          environment: "node",
          include: ["src/**/*.test.ts"],
        },
      },
      "apps/auth",
      "packages/api-contracts",
      "packages/sdk",
      "packages/shared-kernel",
      "packages/ui",
      "packages/ea-clubs",
      "packages/identity",
      "packages/game-data",
      "packages/organizations",
      "packages/competitions",
      "packages/results",
      "packages/scheduling",
      "packages/statistics",
      "packages/public-portal",
      "packages/teams",
      "packages/notifications",
      "packages/billing",
      "packages/analytics",
      "packages/logger",
      "apps/mobile",
      // Storybook component tests (stories as tests) in a real browser.
      storybookVitestProject(),
      "tools/oxlint/futrob",
    ],
    coverage: {
      // Ratchet: floors just under the current baseline so coverage can only go up.
      thresholds: {
        statements: 72,
        branches: 65,
        functions: 69,
        lines: 74,
      },
      // Generated OAS artifacts are JSON/YAML, not instrumentable JS.
      exclude: ["**/openapi/*.{json,yaml}"],
    },
  },
});
