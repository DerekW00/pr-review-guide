import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@prg/core": fileURLToPath(new URL("./packages/core/src/index.ts", import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          include: ["packages/{core,cli}/src/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "web",
          include: ["packages/web/src/**/*.test.{ts,tsx}"],
          environment: "jsdom",
          css: { include: [/style\.css/] },
          setupFiles: ["packages/web/src/test-setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "e2e",
          include: ["packages/cli/src/**/*.e2e.ts"],
          testTimeout: 60_000,
        },
      },
    ],
  },
});
