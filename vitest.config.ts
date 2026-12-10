import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@pulsescope/sdk-node": path.resolve(__dirname, "packages/sdk-node/src/index.ts"),
      "@pulsescope/shared": path.resolve(__dirname, "packages/shared/src/index.ts"),
      "@web": path.resolve(__dirname, "apps/web/src"),
      "@worker": path.resolve(__dirname, "apps/worker/src"),
    },
  },
});
