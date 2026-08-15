// Declaration merges with the WXT-generated `interface ImportMetaEnv` in .wxt/types/globals.d.ts.
// WXT_API_BASE is a build-time override (see utils/api.ts) — not written by WXT's own codegen.
interface ImportMetaEnv {
  readonly WXT_API_BASE?: string;
}
