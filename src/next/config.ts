/**
 * Stage 8.5 — `withYangEngine(nextConfig)`: the Next.js configuration helper
 * for a static-export site that runs the whole YANG engine in the browser.
 *
 * A build-time object transform with no `next` import (the helper stays a
 * plain function the config file can call from any version of Next.js):
 * it sets the export-only defaults the engine's deployment story needs,
 * refuses configs that contradict them (a conflicting setting would produce
 * an `out/` that silently requires a Node server), and passes everything
 * else through untouched — including `basePath`/`assetPrefix` the caller set.
 *
 * The precompiled schema (`yang-ts precompile`) and the module
 * worker (`spawnYangWorker`) need no further configuration: `public/` assets
 * and `new Worker(new URL(…))` are handled by the bundler — see doc/NEXTJS.md.
 */

/** Next.js config shape accepted by {@link withYangEngine} (any key passes through).
 * @public
 */
export interface YangNextConfig {
  /** Any Next.js config key passes through unchanged. */
  [key: string]: unknown;
  /** Next.js output mode; forced to "export" by withYangEngine. */
  output?: string | undefined;
  /** URL prefix propagated to basePath/assetPrefix by withYangEngine. */
  basePath?: string | undefined;
  /** Asset prefix; defaulted from basePath when the caller leaves it unset. */
  assetPrefix?: string | undefined;
  /** Image optimizer settings; forced to `{ unoptimized: true }` by withYangEngine. */
  images?: { [key: string]: unknown; unoptimized?: boolean | undefined };
  /** Environment variables; NEXT_PUBLIC_BASE_PATH is inlined here when basePath propagates. */
  env?: { [key: string]: unknown } | undefined;
}

/** Options for {@link withYangEngine}.
 * @public
 */
export interface WithYangEngineOptions {
  /**
   * The site is served under a sub-path (device or gateway): applied to
   * `basePath` and, when the caller did not point assets elsewhere, to
   * `assetPrefix`. Explicit caller values are never overridden.
   */
  basePath?: string | undefined;
  /**
   * Forwarded only when the caller did not set the key — no implicit default:
   * an omitted option keeps Next.js's own default (`false`).
   */
  trailingSlash?: boolean | undefined;
}

/** Images must be unoptimized: an exported site has no optimizer server to call. */
function imagesBlock(config: YangNextConfig): void {
  const images: { [key: string]: unknown; unoptimized?: boolean | undefined } =
    { ...config.images };
  if (images.unoptimized === false) {
    throw new Error(
      "withYangEngine requires images.unoptimized: true — an exported site has no image optimizer server to call.",
    );
  }
  images.unoptimized = true;
  config.images = images;
}

/** One source feeds basePath, assetPrefix and the inlined constant the browser reads (yangAssetUrl).
 * @public
 */
function applyBasePath(config: YangNextConfig, basePath: string): void {
  if (config.basePath === undefined) {
    config.basePath = basePath;
  }
  if (config.assetPrefix === undefined) {
    config.assetPrefix = basePath;
  }
  // An explicit caller entry is never overridden.
  const env: { [key: string]: unknown } = { ...config.env };
  if (env.NEXT_PUBLIC_BASE_PATH === undefined) {
    env.NEXT_PUBLIC_BASE_PATH = basePath;
  }
  config.env = env;
}

/** Wire a static-export Next.js config for the engine (images unoptimized, basePath propagation).
 *
 * @param nextConfig - The caller's Next.js config; copied, never mutated in place.
 * @param options - `basePath` propagation and `trailingSlash` forwarding; absent = no propagation.
 * @returns A new config with `output: "export"`, `images.unoptimized: true` and propagated `basePath`/`assetPrefix`/`NEXT_PUBLIC_BASE_PATH`; everything else passes through untouched.
 *
 * @public
 */
export function withYangEngine(
  nextConfig: YangNextConfig | undefined = undefined,
  options: WithYangEngineOptions = {},
): YangNextConfig {
  const config: YangNextConfig = { ...nextConfig };
  if (config.output !== undefined && config.output !== "export") {
    throw new Error(
      `withYangEngine is for a static export (output: 'export'); the config sets output: '${config.output}'. ` +
        "The engine needs no server runtime, so drop the override or drop the helper.",
    );
  }
  imagesBlock(config);
  config.output = "export";
  if (options.basePath !== undefined) {
    applyBasePath(config, options.basePath);
  }
  if (
    options.trailingSlash !== undefined &&
    config.trailingSlash === undefined
  ) {
    config.trailingSlash = options.trailingSlash;
  }
  return config;
}
