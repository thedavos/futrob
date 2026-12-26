import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "adr-verification",
    environment: "node",
    include: ["*.test.ts"],
  },
});
