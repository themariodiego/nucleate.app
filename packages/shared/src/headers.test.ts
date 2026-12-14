import { describe, expect, it } from 'vitest';
import { apiHeaders, fileHeaders, forbidsChange, pageHeaders, pwaFileHeaders } from './headers';

describe('shared security and PWA headers', () => {
  it('allows same-origin service workers and web app manifests in CSP without inline scripts', () => {
    const csp = pageHeaders['Content-Security-Policy'];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("'unsafe-inline'");
  });

  it('serves /sw.js and /manifest.webmanifest with no-cache and explicit manifest MIME type', () => {
    expect(pwaFileHeaders['/sw.js']).toEqual({ 'Cache-Control': 'no-cache' });
    expect(pwaFileHeaders['/manifest.webmanifest']).toEqual({
      'Cache-Control': 'no-cache',
      'Content-Type': 'application/manifest+json',
    });
    expect(forbidsChange(pwaFileHeaders['/sw.js']?.['Cache-Control'])).toBe(false);
    expect(forbidsChange(pwaFileHeaders['/manifest.webmanifest']?.['Cache-Control'])).toBe(false);
  });

  it('keeps no-transform on pages alone and no-store on API responses', () => {
    expect(forbidsChange(pageHeaders['Cache-Control'])).toBe(true);
    expect(forbidsChange(fileHeaders['Cache-Control'])).toBe(false);
    expect(apiHeaders['Cache-Control']).toBe('no-store');
  });
});
