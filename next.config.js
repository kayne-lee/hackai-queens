/** @type {import("next").NextConfig} */
import "./src/env.js";

/** @type {import("next").NextConfig} */
const config = {
  // The OpenCode SDK is loaded at runtime (under Bun) so its modern syntax
  // isn't bundled/transpiled by Next's compiler.
  serverExternalPackages: ["@opencode/sdk", "playwright-core"],
  // The gate is `pnpm typecheck`, not `next build`. The strict ESLint config
  // flags pre-existing style rules that would otherwise fail production builds
  // (e.g. in Docker). Type checking still runs during `next build`.
  eslint: { ignoreDuringBuilds: true },
};

export default config;
