/** Stage 8.5 — the engine's Next.js deployment helpers, under `yang-browser-engine/next`.
 *
 * @packageDocumentation
 */
export {
  withYangEngine,
  type YangNextConfig,
  type WithYangEngineOptions,
} from "./config.js";
export { yangAssetUrl } from "./asset-url.js";
export {
  parseYangRuntimeConfig,
  loadYangRuntimeConfig,
  YangRuntimeConfigError,
  type YangRuntimeConfig,
  type YangRuntimeConfigOptions,
  type ResolvedYangRuntimeConfig,
} from "./runtime-config.js";
