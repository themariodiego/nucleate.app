/** Whether this build is for the local app or the preview. Set in apps/web/vite.config.ts when the Worker is built. */
declare const __LOCAL_OR_PREVIEW__: boolean;

interface Env {
  /**
   * The demo door's code, on the preview alone. The Worker's configuration does not name it,
   * because its value is in no file: each deploy hands it over as a variable, which the product
   * owner reads in the Cloudflare dashboard (scripts/deploy-preview.mjs, docs/PREVIEW.md).
   */
  DEMO_CODE?: string | undefined;
}
