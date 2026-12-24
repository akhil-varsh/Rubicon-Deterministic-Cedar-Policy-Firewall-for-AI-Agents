import type { NextConfig } from "next";

const cedarFiles = [
  "./node_modules/@cedar-policy/cedar-wasm/package.json",
  "./node_modules/@cedar-policy/cedar-wasm/nodejs/**",
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["@cedar-policy/cedar-wasm"],
  outputFileTracingIncludes: {
    "/api/simulations/*": cedarFiles,
    "/api/policies/compile": cedarFiles,
    "/api/playground/attack": cedarFiles,
  },
  // The project uses TypeScript 5, which provides the compiler API.
  experimental: { useTypeScriptCli: false },
  webpack(config) {
    // Run Tailwind before Next's existing global CSS rules.
    config.module.rules.unshift({
      resource: /src[\\/]app[\\/]globals\.css$/,
      enforce: "pre",
      use: "@tailwindcss/turbopack",
    });
    return config;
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
