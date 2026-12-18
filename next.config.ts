import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // yahoo-finance2 is a server-only dependency; keep it out of the bundler.
  serverExternalPackages: ["yahoo-finance2"],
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
