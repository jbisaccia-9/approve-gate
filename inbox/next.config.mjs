import path from "node:path";
import { fileURLToPath } from "node:url";

// The app imports the gate straight from ../src, so the repo root is the
// project root as far as bundling and file tracing are concerned.
const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** @type {import("next").NextConfig} */
const config = {
  outputFileTracingRoot: repoRoot,
  poweredByHeader: false,
  // The core is NodeNext TypeScript, which imports "./gate.js" meaning
  // "./gate.ts". webpack's extensionAlias resolves that; Turbopack (Next's
  // default bundler) doesn't yet, which is why the scripts pass --webpack.
  webpack(cfg) {
    cfg.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return cfg;
  },
};

export default config;
