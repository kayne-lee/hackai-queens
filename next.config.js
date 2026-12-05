/** @type {import("next").NextConfig} */
import "./src/env.js";

/** @type {import("next").NextConfig} */
const config = {
  // The OpenCode SDK is loaded at runtime (under Bun) so its modern syntax
  // isn't bundled/transpiled by Next's compiler.
  serverExternalPackages: ["@opencode/sdk", "playwright-core"],
};

export default config;
