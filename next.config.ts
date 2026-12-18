import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Database drivers load their own files at run time (PGlite ships a WebAssembly build); keep them out of the server bundle.
  serverExternalPackages: ["pg", "@electric-sql/pglite", "node-cron"],
};

export default nextConfig;
