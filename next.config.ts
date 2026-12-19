import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Job photos can be up to 8 MB; the default Server Action body limit is 1 MB.
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
  },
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
