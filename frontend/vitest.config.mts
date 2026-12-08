import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname) },
  },
  test: {
    // Pure logic and PDF tests run in Node; component tests opt into jsdom with a
    // `// @vitest-environment jsdom` comment at the top of the file.
    environment: "node",
    setupFiles: ["./test/setup.ts"],
    // Playwright owns the end-to-end specs.
    exclude: ["node_modules/**", "e2e/**", ".next/**"],
  },
});
