/** Whether this build is for the local app or the preview. Set in apps/web/vite.config.ts when the Worker is built. */
declare const __LOCAL_OR_PREVIEW__: boolean;

interface Env {
  /**
   * The demo door's code, on the preview alone. The Worker's configuration does not name it,
   * because its value is in no file: each deploy hands it over as a variable, which the product
   * owner reads in the Cloudflare dashboard (scripts/deploy-preview.mjs, docs/PREVIEW.md).
   */
  DEMO_CODE?: string | undefined;
  /** Public HTTPS origin for production email links (e.g. `https://dk.nucleate.app`). */
  APP_ORIGIN?: string | undefined;
  /** Email delivery provider: `'outbox'` (local/preview/tests) or `'resend'` (production). */
  EMAIL_PROVIDER?: string | undefined;
  /** Verified Resend sender header (e.g. `Nucleate <noreply@nucleate.app>`). */
  RESEND_FROM?: string | undefined;
  /** Resend API key secret (production only). */
  RESEND_API_KEY?: string | undefined;
  /** Optional production destination for lead-escalated maintainer feedback handoffs. */
  MAINTAINER_EMAIL?: string | undefined;
  /** Production session secret (wrangler secret). */
  SESSION_SECRET?: string | undefined;
}
