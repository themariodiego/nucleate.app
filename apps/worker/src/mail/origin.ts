/**
 * Validates and canonicalizes an `https://` origin string with no path, query, fragment, or
 * embedded credentials. Used to enforce trusted HTTPS `APP_ORIGIN` in production (Q48).
 */
export function httpsOriginOf(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  const parsed = URL.parse(trimmed);
  if (!parsed) return undefined;
  if (parsed.protocol !== 'https:' || !parsed.hostname) return undefined;
  if (parsed.username || parsed.password) return undefined;
  if ((parsed.pathname !== '/' && parsed.pathname !== '') || parsed.search || parsed.hash) {
    return undefined;
  }
  return parsed.origin;
}

export interface MailConfigEnv {
  ENVIRONMENT?: string | undefined;
  APP_ORIGIN?: string | undefined;
  EMAIL_PROVIDER?: string | undefined;
  RESEND_FROM?: string | undefined;
  RESEND_API_KEY?: string | undefined;
}

/**
 * Resolves the public origin for outbound links.
 * - In `production`: ALWAYS reads `env.APP_ORIGIN` and requires a valid `https://` origin, never
 *   trusting untrusted request `Host` headers (question Q48).
 * - In `local` / `preview` (and tests): uses `new URL(requestUrl).origin` when given.
 */
export function publicOriginOf(
  env: Pick<MailConfigEnv, 'ENVIRONMENT' | 'APP_ORIGIN'>,
  requestUrl?: string,
): string {
  if (env.ENVIRONMENT === 'production') {
    const origin = httpsOriginOf(env.APP_ORIGIN);
    if (!origin) {
      throw new Error('Production APP_ORIGIN must be configured as an https:// origin.');
    }
    return origin;
  }
  if (requestUrl) return new URL(requestUrl).origin;
  const configured = env.APP_ORIGIN?.trim();
  if (configured) {
    const parsed = URL.parse(configured);
    if (parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
      return parsed.origin;
    }
  }
  throw new Error('Cannot determine public origin without a request URL.');
}

/**
 * Whether the Worker is running in `production` with a complete live Resend configuration
 * (`EMAIL_PROVIDER === 'resend'`, `RESEND_API_KEY`, `RESEND_FROM`, and HTTPS `APP_ORIGIN`).
 */
export function hasProductionMailConfig(env: MailConfigEnv): boolean {
  if (env.ENVIRONMENT !== 'production') return false;
  if (env.EMAIL_PROVIDER !== 'resend') return false;
  if (!env.RESEND_API_KEY?.trim() || !env.RESEND_FROM?.trim()) return false;
  return httpsOriginOf(env.APP_ORIGIN) !== undefined;
}
