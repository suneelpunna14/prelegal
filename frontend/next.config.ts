import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Built as static files into out/ and served by the FastAPI backend.
  output: "export",
  // Each route becomes <route>/index.html, which the backend serves for /<route>/.
  trailingSlash: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
