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
    // jsdom role queries over the full NDA preview are slow, especially when test
    // files run in parallel; the default 5 s is too tight on a busy machine.
    testTimeout: 15_000,
    // Playwright owns the end-to-end specs.
    exclude: ["node_modules/**", "e2e/**", ".next/**"],
  },
});
