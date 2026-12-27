import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    alias: { "@": fileURLToPath(new URL("../../../apps/api/src", import.meta.url)) },
    dedupe: ["zod"],
  },
  test: {
    include: ["consistency.test.ts"],
    setupFiles: ["../../../apps/api/src/http/openapi/zod-openapi-setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
