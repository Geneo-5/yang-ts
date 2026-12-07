/** Stage 8.5 — the engine's Next.js deployment helpers, under `yang-browser-engine/next`. */
export {
  withYangEngine,
  type YangNextConfig, type WithYangEngineOptions,
} from "./config.js";
export { yangAssetUrl } from "./asset-url.js";
export {
  parseYangRuntimeConfig, YangRuntimeConfigError,
  type YangRuntimeConfig,
} from "./runtime-config.js";
