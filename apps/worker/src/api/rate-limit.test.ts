import { connectorScopes, consentSchema } from '@nucleate/shared';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clientIpOf,
  rateLimitBucket,
  rateLimitRules,
  takeIpRateLimit,
  takeRateLimit,
} from '../auth/rate-limit';
import { clock } from '../clock';
import { resetDemoData } from '../demo/demo';
import { openDirectory } from '../directory/directory';
import { rateLimits } from '../directory/schema';
import worker from '../index';

const origin = 'https://nucleate.test';
const json = { 'Content-Type': 'application/json' };

async function ask(path: string, init?: RequestInit) {
  const after = createExecutionContext();
  const response = await worker.fetch(new Request(origin + path, init), env, after);
  await waitOnExecutionContext(after);
  return response;
}

async function signedIn(person: string) {
  const door = await ask(`/api/demo/session/${person}`, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  const [cookie = ''] = door.headers.getSetCookie();
  return { Origin: origin, Cookie: cookie.split(';', 1).join(), ...json };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetDemoData(env, clock.now(), true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('clientIpOf', () => {
  it('prefers CF-Connecting-IP and ignores X-Forwarded-For outside local environment', () => {
    const req = new Request(origin, {
      headers: { 'CF-Connecting-IP': '203.0.113.5', 'X-Forwarded-For': '198.51.100.9' },
    });
    expect(clientIpOf(req, env)).toBe('203.0.113.5');

    const spoofed = new Request(origin, {
      headers: { 'X-Forwarded-For': '198.51.100.9, 10.0.0.1' },
    });
    expect(clientIpOf(spoofed, env)).toBe('198.51.100.9');
    expect(clientIpOf(spoofed, { ...env, ENVIRONMENT: 'preview' })).toBe('unknown');
    expect(clientIpOf(spoofed, { ...env, ENVIRONMENT: 'production' })).toBe('unknown');

    const localLoopback = new Request(origin, {
      headers: { 'CF-Connecting-IP': '::1', 'X-Forwarded-For': '2001:db8::9' },
    });
    expect(clientIpOf(localLoopback, env)).toBe('2001:db8::9');
    expect(clientIpOf(localLoopback, { ...env, ENVIRONMENT: 'preview' })).toBe('::1');
    expect(clientIpOf(localLoopback, { ...env, ENVIRONMENT: 'production' })).toBe('::1');
  });

  it('bypasses IP buckets only for unforwarded loopback in local and enforces strictly in preview and production', async () => {
    const base = new Date('2026-12-13T09:00:00.000Z');
    const rule = { limit: 1, windowSeconds: 60 };
    const unforwardedLoopback = new Request(origin, { headers: { 'CF-Connecting-IP': '::1' } });
    const unforwardedNoHeader = new Request(origin);
    const forwardedLocal = new Request(origin, {
      headers: { 'CF-Connecting-IP': '::1', 'X-Forwarded-For': '198.51.100.77' },
    });

    // Unforwarded loopback never trips IP buckets in local.
    for (let i = 0; i < 3; i += 1) {
      expect(await takeIpRateLimit(unforwardedLoopback, env, 'test:ip', rule, base)).toEqual({
        allowed: true,
      });
      expect(await takeIpRateLimit(unforwardedNoHeader, env, 'test:ip', rule, base)).toEqual({
        allowed: true,
      });
    }

    // Explicitly forwarded non-loopback IP IS enforced in local.
    expect(await takeIpRateLimit(forwardedLocal, env, 'test:ip', rule, base)).toEqual({
      allowed: true,
    });
    expect(await takeIpRateLimit(forwardedLocal, env, 'test:ip', rule, base)).toMatchObject({
      allowed: false,
    });

    // Preview and production ALWAYS enforce loopback and unknown IPs strictly.
    for (const environment of ['preview', 'production'] as const) {
      const strictEnv = { ...env, ENVIRONMENT: environment };
      const scope = `test:${environment}:ip`;
      expect(await takeIpRateLimit(unforwardedLoopback, strictEnv, scope, rule, base)).toEqual({
        allowed: true,
      });
      expect(
        await takeIpRateLimit(unforwardedLoopback, strictEnv, scope, rule, base),
      ).toMatchObject({ allowed: false });
    }
  });
});

describe('Sign-in link rate limits', () => {
  it('rate-limits sign-in links per normalized email without leaking account existence and stores only hashed bucket keys', async () => {
    const base = new Date('2026-12-13T10:00:00.000Z');
    vi.spyOn(clock, 'now').mockReturnValue(base);
    const knownEmail = 'alpha.member1@nucleate.test';
    const unknownEmail = 'nobody-here@nucleate.test';

    // Both existing and unknown emails hit 429 at the exact same threshold (10 per 15 min).
    for (const [label, email, ip] of [
      ['known', knownEmail, '198.51.100.11'],
      ['unknown', unknownEmail, '198.51.100.12'],
    ] as const) {
      for (let i = 0; i < rateLimitRules.signInEmail.limit; i += 1) {
        const variant = i % 2 === 0 ? email : `  ${email.toUpperCase()}  `;
        const res = await ask('/api/sign-in/links', {
          method: 'POST',
          headers: { Origin: origin, 'X-Forwarded-For': ip, ...json },
          body: JSON.stringify({ email: variant }),
        });
        expect(res.status, `${label} try ${i + 1}`).toBe(204);
      }
      const blocked = await ask('/api/sign-in/links', {
        method: 'POST',
        headers: { Origin: origin, 'X-Forwarded-For': ip, ...json },
        body: JSON.stringify({ email }),
      });
      expect(blocked.status, `${label} 11th try`).toBe(429);
      const retryAfter = Number(blocked.headers.get('Retry-After'));
      expect(retryAfter).toBeGreaterThan(0);
      expect(retryAfter).toBeLessThanOrEqual(rateLimitRules.signInEmail.windowSeconds);
      expect(await blocked.json()).toEqual({
        refused: 'tooManyRequests',
        retryAfterSeconds: retryAfter,
      });
    }

    // Verify zero raw email addresses or IP addresses are stored in rate_limits.
    const rows = await openDirectory(env).select().from(rateLimits);
    expect(rows.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(rows);
    expect(serialized).not.toContain(knownEmail);
    expect(serialized).not.toContain(unknownEmail);
    expect(serialized).not.toContain('198.51.100.11');
    expect(serialized).not.toContain('198.51.100.12');

    // Advancing past the 15-minute window resets the bucket cleanly.
    vi.spyOn(clock, 'now').mockReturnValue(
      new Date(base.getTime() + rateLimitRules.signInEmail.windowSeconds * 1000 + 1000),
    );
    const recovered = await ask('/api/sign-in/links', {
      method: 'POST',
      headers: { Origin: origin, 'X-Forwarded-For': '198.51.100.11', ...json },
      body: JSON.stringify({ email: knownEmail }),
    });
    expect(recovered.status).toBe(204);
  });

  it(
    'rate-limits sign-in links per client IP across distinct emails without blocking another IP',
    { timeout: 15_000 },
    async () => {
      const base = new Date('2026-12-13T11:00:00.000Z');
      vi.spyOn(clock, 'now').mockReturnValue(base);
      const noisyIp = '198.51.100.21';
      for (let i = 0; i < rateLimitRules.signInIp.limit; i += 1) {
        const res = await ask('/api/sign-in/links', {
          method: 'POST',
          headers: { Origin: origin, 'X-Forwarded-For': noisyIp, ...json },
          body: JSON.stringify({ email: `person-${i}@nucleate.test` }),
        });
        expect(res.status, `ip try ${i + 1}`).toBe(204);
      }
      const blocked = await ask('/api/sign-in/links', {
        method: 'POST',
        headers: { Origin: origin, 'X-Forwarded-For': noisyIp, ...json },
        body: JSON.stringify({ email: 'fresh-person@nucleate.test' }),
      });
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);

      // Another IP is unaffected.
      const otherIp = await ask('/api/sign-in/links', {
        method: 'POST',
        headers: { Origin: origin, 'X-Forwarded-For': '198.51.100.22', ...json },
        body: JSON.stringify({ email: 'fresh-person@nucleate.test' }),
      });
      expect(otherIp.status).toBe(204);
    },
  );

  it(
    'checks sign-in:ip before incrementing sign-in:email so a rate-limited IP cannot lock out a victim email',
    { timeout: 15_000 },
    async () => {
      const base = new Date('2026-12-13T11:30:00.000Z');
      vi.spyOn(clock, 'now').mockReturnValue(base);
      const attackerIp = '198.51.100.41';
      const victimEmail = 'victim.member@nucleate.test';

      // Exhaust the attacker IP's 60/15m budget across unrelated emails.
      for (let i = 0; i < rateLimitRules.signInIp.limit; i += 1) {
        const res = await ask('/api/sign-in/links', {
          method: 'POST',
          headers: { Origin: origin, 'X-Forwarded-For': attackerIp, ...json },
          body: JSON.stringify({ email: `decoy-${i}@nucleate.test` }),
        });
        expect(res.status, `decoy ${i + 1}`).toBe(204);
      }

      // Flood the victim email from the already-limited IP: every request is refused with 429.
      for (let i = 0; i < rateLimitRules.signInEmail.limit + 2; i += 1) {
        const blocked = await ask('/api/sign-in/links', {
          method: 'POST',
          headers: { Origin: origin, 'X-Forwarded-For': attackerIp, ...json },
          body: JSON.stringify({ email: victimEmail }),
        });
        expect(blocked.status, `attacker flood ${i + 1}`).toBe(429);
      }

      // From a clean IP, the victim still has their full per-email quota (all 10 succeed before 429).
      const cleanIp = '198.51.100.42';
      for (let i = 0; i < rateLimitRules.signInEmail.limit; i += 1) {
        const res = await ask('/api/sign-in/links', {
          method: 'POST',
          headers: { Origin: origin, 'X-Forwarded-For': cleanIp, ...json },
          body: JSON.stringify({ email: victimEmail }),
        });
        expect(res.status, `victim clean try ${i + 1}`).toBe(204);
      }
      const eleventh = await ask('/api/sign-in/links', {
        method: 'POST',
        headers: { Origin: origin, 'X-Forwarded-For': cleanIp, ...json },
        body: JSON.stringify({ email: victimEmail }),
      });
      expect(eleventh.status).toBe(429);
    },
  );

  it(
    'rate-limits POST /api/sign-in and POST /api/invitation per IP (signInOpenIp)',
    { timeout: 15_000 },
    async () => {
      const base = new Date('2026-12-13T11:45:00.000Z');
      vi.spyOn(clock, 'now').mockReturnValue(base);

      for (const [path, noisyIp, cleanIp] of [
        ['/api/sign-in', '198.51.100.51', '198.51.100.52'],
        ['/api/invitation', '198.51.100.53', '198.51.100.54'],
      ] as const) {
        for (let i = 0; i < rateLimitRules.signInOpenIp.limit; i += 1) {
          const res = await ask(path, {
            method: 'POST',
            headers: { Origin: origin, 'X-Forwarded-For': noisyIp, ...json },
            body: JSON.stringify({ token: `missing-token-${i}` }),
          });
          expect(res.status, `${path} try ${i + 1}`).toBe(404);
        }
        const blocked = await ask(path, {
          method: 'POST',
          headers: { Origin: origin, 'X-Forwarded-For': noisyIp, ...json },
          body: JSON.stringify({ token: 'missing-token-overflow' }),
        });
        expect(blocked.status, `${path} overflow`).toBe(429);
        expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
        expect(await blocked.json()).toMatchObject({ refused: 'tooManyRequests' });

        const unaffected = await ask(path, {
          method: 'POST',
          headers: { Origin: origin, 'X-Forwarded-For': cleanIp, ...json },
          body: JSON.stringify({ token: 'missing-token-clean' }),
        });
        expect(unaffected.status, `${path} clean ip`).toBe(404);
      }
    },
  );
});

describe('Invitation rate limits', () => {
  it(
    'rate-limits invitations per member and per chapter, never lets non-leads drain the chapter bucket, and isolates chapters',
    { timeout: 15_000 },
    async () => {
      const base = new Date('2026-12-13T12:00:00.000Z');
      vi.spyOn(clock, 'now').mockReturnValue(base);
      const [alphaLead, alphaMember, betaLead] = await Promise.all([
        signedIn('alpha.lead'),
        signedIn('alpha.member1'),
        signedIn('beta.lead'),
      ]);

      // Non-lead receives 403 and does not burn the chapter bucket.
      for (let i = 0; i < 5; i += 1) {
        const forbidden = await ask('/api/c/alpha/invitations', {
          method: 'POST',
          headers: alphaMember,
          body: JSON.stringify({ people: [{ email: `nope-${i}@nucleate.test`, role: 'member' }] }),
        });
        expect(forbidden.status).toBe(403);
      }

      // Promote alpha.coordinator to a second lead to verify per-chapter limit across two leads.
      const promoted = await ask('/api/c/alpha/people/member-demo-alpha.coordinator', {
        method: 'PATCH',
        headers: alphaLead,
        body: JSON.stringify({ role: 'lead' }),
      });
      expect(promoted.status).toBe(200);
      const secondLead = await signedIn('alpha.coordinator');

      // First lead sends 20 invitations and hits the per-member limit on the 21st.
      for (let i = 0; i < rateLimitRules.inviteMember.limit; i += 1) {
        const res = await ask('/api/c/alpha/invitations', {
          method: 'POST',
          headers: alphaLead,
          body: JSON.stringify({
            people: [{ email: `invite-a-${i}@nucleate.test`, role: 'member' }],
          }),
        });
        expect(res.status, `lead1 invite ${i + 1}`).toBe(201);
      }
      const lead1Blocked = await ask('/api/c/alpha/invitations', {
        method: 'POST',
        headers: alphaLead,
        body: JSON.stringify({
          people: [{ email: 'invite-a-overflow@nucleate.test', role: 'member' }],
        }),
      });
      expect(lead1Blocked.status).toBe(429);
      expect(Number(lead1Blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await lead1Blocked.json()).toMatchObject({ refused: 'tooManyRequests' });

      // Second lead in Alpha can still send the remaining 10 up to the chapter limit (30/hr), then hits 429.
      const remainingChapter =
        rateLimitRules.inviteChapter.limit - rateLimitRules.inviteMember.limit;
      for (let i = 0; i < remainingChapter; i += 1) {
        const res = await ask('/api/c/alpha/invitations', {
          method: 'POST',
          headers: secondLead,
          body: JSON.stringify({
            people: [{ email: `invite-b-${i}@nucleate.test`, role: 'member' }],
          }),
        });
        expect(res.status, `lead2 invite ${i + 1}`).toBe(201);
      }
      const chapterBlocked = await ask('/api/c/alpha/invitations', {
        method: 'POST',
        headers: secondLead,
        body: JSON.stringify({
          people: [{ email: 'invite-b-overflow@nucleate.test', role: 'member' }],
        }),
      });
      expect(chapterBlocked.status).toBe(429);

      // Beta chapter is completely isolated and unaffected.
      const betaOk = await ask('/api/c/beta/invitations', {
        method: 'POST',
        headers: betaLead,
        body: JSON.stringify({
          people: [{ email: 'beta-invite-ok@nucleate.test', role: 'member' }],
        }),
      });
      expect(betaOk.status).toBe(201);
    },
  );

  it('returns 412 before consuming the invitation bucket and shares limits across invite, resend, and member import', async () => {
    const base = new Date('2026-12-13T12:30:00.000Z');
    vi.spyOn(clock, 'now').mockReturnValue(base);
    const alphaLead = await signedIn('alpha.lead');
    const wrongMemberHeaders = { ...alphaLead, 'X-Expected-Member': 'member-wrong-id' };

    // Mismatched X-Expected-Member returns 412 before touching the rate-limit bucket.
    for (let i = 0; i < 5; i += 1) {
      const inviteMismatch = await ask('/api/c/alpha/invitations', {
        method: 'POST',
        headers: wrongMemberHeaders,
        body: JSON.stringify({ people: [{ email: `stale-${i}@nucleate.test`, role: 'member' }] }),
      });
      expect(inviteMismatch.status, `invite 412 #${i + 1}`).toBe(412);

      const importMismatch = await ask('/api/c/alpha/imports/members', {
        method: 'POST',
        headers: wrongMemberHeaders,
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          people: [{ email: `stale-imp-${i}@nucleate.test`, role: 'member' }],
        }),
      });
      expect(importMismatch.status, `import 412 #${i + 1}`).toBe(412);
    }

    // Create one invitation (1/20 of the lead's hourly bucket).
    const created = await ask('/api/c/alpha/invitations', {
      method: 'POST',
      headers: alphaLead,
      body: JSON.stringify({ people: [{ email: 'resend-target@nucleate.test', role: 'member' }] }),
    });
    expect(created.status).toBe(201);
    const { invitations } = await created.json<{ invitations: { id: string; email: string }[] }>();
    const targetId = invitations.find((row) => row.email === 'resend-target@nucleate.test')?.id;
    expect(targetId).toBeTruthy();

    // Resend 10 times (2..11 of 20).
    for (let i = 0; i < 10; i += 1) {
      const resent = await ask(`/api/c/alpha/invitations/${targetId}/resend`, {
        method: 'POST',
        headers: alphaLead,
      });
      expect(resent.status, `resend #${i + 1}`).toBe(204);
    }

    // Import members 9 times (12..20 of 20) — proves the 10 earlier 412s consumed zero quota.
    for (let i = 0; i < rateLimitRules.inviteMember.limit - 11; i += 1) {
      const imported = await ask('/api/c/alpha/imports/members', {
        method: 'POST',
        headers: alphaLead,
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          people: [{ email: `imported-${i}@nucleate.test`, role: 'member' }],
        }),
      });
      expect(imported.status, `import #${i + 1}`).toBe(201);
    }

    // All three invitation-sending routes now refuse with 429 + Retry-After.
    const resendBlocked = await ask(`/api/c/alpha/invitations/${targetId}/resend`, {
      method: 'POST',
      headers: alphaLead,
    });
    expect(resendBlocked.status).toBe(429);
    expect(Number(resendBlocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(await resendBlocked.json()).toMatchObject({ refused: 'tooManyRequests' });

    const importBlocked = await ask('/api/c/alpha/imports/members', {
      method: 'POST',
      headers: alphaLead,
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        people: [{ email: 'imported-overflow@nucleate.test', role: 'member' }],
      }),
    });
    expect(importBlocked.status).toBe(429);
    expect(Number(importBlocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(await importBlocked.json()).toMatchObject({ refused: 'tooManyRequests' });
  });

  it('enforces weighted takeRateLimit atomically without burning remaining quota on oversized refusal', async () => {
    const base = new Date('2026-12-13T12:40:00.000Z');
    const rule = { limit: 10, windowSeconds: 60 };
    const bucket = (weight: number) => rateLimitBucket('test:weighted', 'actor-1', rule, weight);

    // Weight exceeding total limit or non-finite weight fails closed without mutating.
    for (const badWeight of [11, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(await takeRateLimit(env, [await bucket(badWeight)], base)).toEqual({
        allowed: false,
        retryAfterSeconds: 60,
      });
    }

    // Consume 7 of 10.
    expect(await takeRateLimit(env, [await bucket(7)], base)).toEqual({ allowed: true });

    // Request of weight 4 would exceed 10 (7 + 4 = 11): refused AND leaves counter at 7.
    const refused = await takeRateLimit(env, [await bucket(4)], base);
    expect(refused).toMatchObject({ allowed: false });
    if (!refused.allowed) expect(refused.retryAfterSeconds).toBe(60);

    // Request of weight 3 still fits cleanly (7 + 3 = 10).
    expect(await takeRateLimit(env, [await bucket(3)], base)).toEqual({ allowed: true });

    // Weight 1 now fails (10 + 1 = 11).
    expect(await takeRateLimit(env, [await bucket(1)], base)).toMatchObject({ allowed: false });
  });

  it(
    'enforces recipient-weighted hourly quotas per lead and per chapter across invite, import, and resend',
    { timeout: 20_000 },
    async () => {
      const base = new Date('2026-12-13T12:45:00.000Z');
      vi.spyOn(clock, 'now').mockReturnValue(base);
      const [alphaLead, betaLead] = await Promise.all([
        signedIn('alpha.lead'),
        signedIn('beta.lead'),
      ]);

      // Promote two more leads in Alpha so we can exercise both lead (200/hr) and chapter (300/hr) recipient caps.
      for (const id of ['member-demo-alpha.coordinator', 'member-demo-alpha.member1']) {
        expect(
          (
            await ask(`/api/c/alpha/people/${id}`, {
              method: 'PATCH',
              headers: alphaLead,
              body: JSON.stringify({ role: 'lead' }),
            })
          ).status,
        ).toBe(200);
      }
      const [lead2, lead3] = await Promise.all([
        signedIn('alpha.coordinator'),
        signedIn('alpha.member1'),
      ]);

      const batchOf = (prefix: string, count: number) =>
        Array.from({ length: count }, (_, idx) => ({
          email: `${prefix}-${idx}@nucleate.test`,
          role: 'member' as const,
        }));

      // Lead 1 invites 50 + 50 + 45 via POST /invitations and 35 via POST /imports/members (total 180/200 in 4 requests).
      const firstInvite = await ask('/api/c/alpha/invitations', {
        method: 'POST',
        headers: alphaLead,
        body: JSON.stringify({ people: batchOf('l1-a', 50) }),
      });
      expect(firstInvite.status).toBe(201);
      const { invitations } = await firstInvite.json<{
        invitations: { id: string; email: string }[];
      }>();
      const resendId = invitations[0]?.id;
      expect(resendId).toBeTruthy();

      expect(
        (
          await ask('/api/c/alpha/invitations', {
            method: 'POST',
            headers: alphaLead,
            body: JSON.stringify({ people: batchOf('l1-b', 50) }),
          })
        ).status,
      ).toBe(201);

      expect(
        (
          await ask('/api/c/alpha/invitations', {
            method: 'POST',
            headers: alphaLead,
            body: JSON.stringify({ people: batchOf('l1-c', 45) }),
          })
        ).status,
      ).toBe(201);

      const firstImport = await ask('/api/c/alpha/imports/members', {
        method: 'POST',
        headers: alphaLead,
        body: JSON.stringify({ requestId: crypto.randomUUID(), people: batchOf('l1-d', 35) }),
      });
      expect(firstImport.status).toBe(201);

      // Lead 1 tries 25 more (180 + 25 = 205 > 200): refused with 429 WITHOUT burning remaining 20 quota!
      const tooLarge = await ask('/api/c/alpha/invitations', {
        method: 'POST',
        headers: alphaLead,
        body: JSON.stringify({ people: batchOf('l1-over', 25) }),
      });
      expect(tooLarge.status).toBe(429);
      expect(Number(tooLarge.headers.get('Retry-After'))).toBeGreaterThan(0);

      // Lead 1 sends 19 more via invite (total 199/200) + 1 resend (total 200/200): both succeed!
      expect(
        (
          await ask('/api/c/alpha/invitations', {
            method: 'POST',
            headers: alphaLead,
            body: JSON.stringify({ people: batchOf('l1-e', 19) }),
          })
        ).status,
      ).toBe(201);
      expect(
        (
          await ask(`/api/c/alpha/invitations/${resendId}/resend`, {
            method: 'POST',
            headers: alphaLead,
          })
        ).status,
      ).toBe(204);

      // Lead 1 is now at 200/200 recipients (only 6 requests used): even 1 resend is refused with 429.
      const lead1Done = await ask(`/api/c/alpha/invitations/${resendId}/resend`, {
        method: 'POST',
        headers: alphaLead,
      });
      expect(lead1Done.status).toBe(429);

      // Lead 2 invites 50 + 40 = 90 recipients (chapter now 290/300).
      expect(
        (
          await ask('/api/c/alpha/invitations', {
            method: 'POST',
            headers: lead2,
            body: JSON.stringify({ people: batchOf('l2-a', 50) }),
          })
        ).status,
      ).toBe(201);
      expect(
        (
          await ask('/api/c/alpha/imports/members', {
            method: 'POST',
            headers: lead2,
            body: JSON.stringify({ requestId: crypto.randomUUID(), people: batchOf('l2-b', 40) }),
          })
        ).status,
      ).toBe(201);

      // Lead 3 tries 15 recipients (chapter 290 + 15 = 305 > 300): refused with 429 without burning
      // EITHER the chapter's last 10 OR Lead 3's own personal request/recipient buckets!
      const chapterOver = await ask('/api/c/alpha/invitations', {
        method: 'POST',
        headers: lead3,
        body: JSON.stringify({ people: batchOf('l3-over', 15) }),
      });
      expect(chapterOver.status).toBe(429);

      const lead3RecipientBucket = (
        await rateLimitBucket(
          'invite:recipients:lead',
          'demo-alpha:demo-alpha.member1',
          rateLimitRules.inviteRecipientsLead,
        )
      ).bucket;
      const lead3MemberBucket = (
        await rateLimitBucket(
          'invite:member',
          'demo-alpha:demo-alpha.member1',
          rateLimitRules.inviteMember,
        )
      ).bucket;
      const lead3Rows = (
        await env.DIRECTORY.prepare('SELECT bucket, count FROM rate_limits WHERE bucket IN (?, ?)')
          .bind(lead3RecipientBucket, lead3MemberBucket)
          .all<{ bucket: string; count: number }>()
      ).results;
      expect(lead3Rows).toEqual([]);

      // Lead 3 sends 10 recipients (chapter 290 + 10 = 300): succeeds!
      expect(
        (
          await ask('/api/c/alpha/invitations', {
            method: 'POST',
            headers: lead3,
            body: JSON.stringify({ people: batchOf('l3-fit', 10) }),
          })
        ).status,
      ).toBe(201);

      // Chapter is now at 300/300 recipients: 1 more from Lead 3 gets 429, while Beta is unaffected.
      expect(
        (
          await ask('/api/c/alpha/invitations', {
            method: 'POST',
            headers: lead3,
            body: JSON.stringify({ people: batchOf('l3-blocked', 1) }),
          })
        ).status,
      ).toBe(429);
      expect(
        (
          await ask('/api/c/beta/invitations', {
            method: 'POST',
            headers: betaLead,
            body: JSON.stringify({ people: batchOf('beta-ok', 5) }),
          })
        ).status,
      ).toBe(201);
    },
  );
});

describe('Connector rate limits', () => {
  it(
    'rate-limits /oauth/register, /oauth/token, /api/c/:chapter/connector/consent, and /mcp with standard 429 + Retry-After',
    { timeout: 20_000 },
    async () => {
      const base = new Date('2026-12-13T13:00:00.000Z');
      vi.spyOn(clock, 'now').mockReturnValue(base);

      // 1. /oauth/register (40 / 15 min per IP)
      const regIp = '198.51.100.31';
      for (let i = 0; i < rateLimitRules.connectorRegisterIp.limit; i += 1) {
        const res = await ask('/oauth/register', {
          method: 'POST',
          headers: { 'X-Forwarded-For': regIp, ...json },
          body: JSON.stringify({
            client_name: `Test Client ${i}`,
            redirect_uris: ['http://localhost:8787/callback'],
          }),
        });
        expect(res.status, `register ${i + 1}`).toBe(201);
      }
      const regBlocked = await ask('/oauth/register', {
        method: 'POST',
        headers: { 'X-Forwarded-For': regIp, ...json },
        body: JSON.stringify({
          client_name: 'Overflow Client',
          redirect_uris: ['http://localhost:8787/callback'],
        }),
      });
      expect(regBlocked.status).toBe(429);
      expect(Number(regBlocked.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await regBlocked.json()).toMatchObject({ error: 'too_many_requests' });

      // 2. /oauth/token (60 / min per IP)
      const tokIp = '198.51.100.32';
      for (let i = 0; i < rateLimitRules.connectorTokenIp.limit; i += 1) {
        const res = await ask('/oauth/token', {
          method: 'POST',
          headers: {
            'X-Forwarded-For': tokIp,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: 'grant_type=authorization_code&code=invalid&client_id=none',
        });
        expect(res.status, `token ${i + 1}`).not.toBe(429);
      }
      const tokBlocked = await ask('/oauth/token', {
        method: 'POST',
        headers: {
          'X-Forwarded-For': tokIp,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=authorization_code&code=invalid&client_id=none',
      });
      expect(tokBlocked.status).toBe(429);
      expect(Number(tokBlocked.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await tokBlocked.json()).toMatchObject({ error: 'too_many_requests' });

      // 3. POST /api/c/:chapter/connector/consent (30 / 15 min per member)
      const leadHeaders = await signedIn('alpha.lead');
      for (let i = 0; i < rateLimitRules.connectorConsentMember.limit; i += 1) {
        const res = await ask('/api/c/alpha/connector/consent', {
          method: 'POST',
          headers: leadHeaders,
          body: JSON.stringify({ handle: `bad-handle-${i}`, allow: false }),
        });
        expect(res.status, `consent ${i + 1}`).toBe(400);
      }
      const consentBlocked = await ask('/api/c/alpha/connector/consent', {
        method: 'POST',
        headers: leadHeaders,
        body: JSON.stringify({ handle: 'bad-handle-overflow', allow: false }),
      });
      expect(consentBlocked.status).toBe(429);
      expect(Number(consentBlocked.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await consentBlocked.json()).toMatchObject({ refused: 'tooManyRequests' });

      // 4. /mcp (120 / min per IP pre-auth)
      const mcpIp = '198.51.100.33';
      for (let i = 0; i < rateLimitRules.connectorMcpIp.limit; i += 1) {
        const res = await ask('/mcp', {
          method: 'POST',
          headers: { 'X-Forwarded-For': mcpIp, ...json },
          body: JSON.stringify({ jsonrpc: '2.0', id: i, method: 'tools/list' }),
        });
        expect(res.status, `mcp ${i + 1}`).not.toBe(429);
      }
      const mcpBlocked = await ask('/mcp', {
        method: 'POST',
        headers: { 'X-Forwarded-For': mcpIp, ...json },
        body: JSON.stringify({ jsonrpc: '2.0', id: 999, method: 'tools/list' }),
      });
      expect(mcpBlocked.status).toBe(429);
      expect(Number(mcpBlocked.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await mcpBlocked.json()).toMatchObject({
        jsonrpc: '2.0',
        error: { code: -32029 },
      });
    },
  );

  it(
    'rate-limits authenticated /mcp calls per member+chapter (conn:mcp:member) independently of IP',
    { timeout: 20_000 },
    async () => {
      const base = new Date('2026-12-13T13:30:00.000Z');
      vi.spyOn(clock, 'now').mockReturnValue(base);

      const base64url = (bytes: ArrayBuffer) =>
        btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/[+/=]/g, (ch) =>
          ch === '+' ? '-' : ch === '/' ? '_' : '',
        );
      const redirectUri = 'http://127.0.0.1:8976/callback';
      const resource = `${origin}/mcp`;

      const issueTokenFor = async (person: string, chapter: string, setupIp: string) => {
        const regRes = await ask('/oauth/register', {
          method: 'POST',
          headers: { 'X-Forwarded-For': setupIp, ...json },
          body: JSON.stringify({
            client_name: `MCP Test ${person}`,
            redirect_uris: [redirectUri],
            token_endpoint_auth_method: 'none',
          }),
        });
        expect(regRes.status).toBe(201);
        const { client_id: clientId } = await regRes.json<{ client_id: string }>();
        const verifier = crypto.randomUUID() + crypto.randomUUID();
        const hashed = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
        const params = new URLSearchParams({
          response_type: 'code',
          client_id: clientId,
          redirect_uri: redirectUri,
          code_challenge: base64url(hashed),
          code_challenge_method: 'S256',
          state: 'mcp-rate-limit-state',
          resource,
          scope: connectorScopes.join(' '),
        });

        const sessionHeaders = await signedIn(person);
        const opened = await ask(`/api/c/${chapter}/connector/consent?${params.toString()}`, {
          headers: { Cookie: sessionHeaders.Cookie },
        });
        expect(opened.status).toBe(200);
        const shown = consentSchema.parse(await opened.json());
        if (!('handle' in shown)) throw new Error('Expected consent handle');
        const consentCookies = [
          sessionHeaders.Cookie,
          ...opened.headers.getSetCookie().map((c) => c.split(';', 1).join()),
        ].join('; ');
        const allowed = await ask(`/api/c/${chapter}/connector/consent`, {
          method: 'POST',
          headers: { Origin: origin, Cookie: consentCookies, ...json },
          body: JSON.stringify({ handle: shown.handle, allow: true }),
        });
        expect(allowed.status).toBe(200);
        const { continueAt } = await allowed.json<{ continueAt: string }>();
        const code = new URL(continueAt).searchParams.get('code') ?? '';
        expect(code).toBeTruthy();

        const tokRes = await ask('/oauth/token', {
          method: 'POST',
          headers: { 'X-Forwarded-For': setupIp },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: clientId,
            redirect_uri: redirectUri,
            code_verifier: verifier,
            resource,
            code,
          }),
        });
        expect(tokRes.status).toBe(200);
        const { access_token: accessToken } = await tokRes.json<{ access_token: string }>();
        return accessToken;
      };

      const leadToken = await issueTokenFor('alpha.lead', 'alpha', '198.51.100.61');
      const memberToken = await issueTokenFor('alpha.member1', 'alpha', '198.51.100.62');

      // Rotate client IPs on every request so conn:mcp:ip (120/m) never fires — only conn:mcp:member (60/m).
      for (let i = 0; i < rateLimitRules.connectorMcpMember.limit; i += 1) {
        const res = await ask('/mcp', {
          method: 'POST',
          headers: {
            'X-Forwarded-For': `198.51.100.${100 + i}`,
            Authorization: `Bearer ${leadToken}`,
            Accept: 'application/json, text/event-stream',
            ...json,
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: 'tools/list', params: {} }),
        });
        expect(res.status, `lead mcp ${i + 1}`).toBe(200);
      }

      const memberBlocked = await ask('/mcp', {
        method: 'POST',
        headers: {
          'X-Forwarded-For': '198.51.100.200',
          Authorization: `Bearer ${leadToken}`,
          Accept: 'application/json, text/event-stream',
          ...json,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 999, method: 'tools/list', params: {} }),
      });
      expect(memberBlocked.status).toBe(429);
      expect(Number(memberBlocked.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await memberBlocked.json()).toMatchObject({
        jsonrpc: '2.0',
        error: { code: -32029 },
      });

      // Another member in the same chapter is unaffected.
      const otherMemberOk = await ask('/mcp', {
        method: 'POST',
        headers: {
          'X-Forwarded-For': '198.51.100.201',
          Authorization: `Bearer ${memberToken}`,
          Accept: 'application/json, text/event-stream',
          ...json,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      });
      expect(otherMemberOk.status).toBe(200);
    },
  );

  it(
    'rate-limits GET /api/c/:chapter/connector/consent per member+chapter before writing D1 consent records',
    { timeout: 20_000 },
    async () => {
      const base = new Date('2026-12-13T14:00:00.000Z');
      vi.spyOn(clock, 'now').mockReturnValue(base);
      const redirectUri = 'http://127.0.0.1:8977/callback';
      const regRes = await ask('/oauth/register', {
        method: 'POST',
        headers: { 'X-Forwarded-For': '198.51.100.71', ...json },
        body: JSON.stringify({
          client_name: 'Consent GET Rate Limit Client',
          redirect_uris: [redirectUri],
          token_endpoint_auth_method: 'none',
        }),
      });
      expect(regRes.status).toBe(201);
      const { client_id: clientId } = await regRes.json<{ client_id: string }>();
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri,
        code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
        code_challenge_method: 'S256',
        state: 'consent-get-rate-limit',
        resource: `${origin}/mcp`,
        scope: connectorScopes.join(' '),
      });

      const [leadHeaders, memberHeaders] = await Promise.all([
        signedIn('alpha.lead'),
        signedIn('alpha.member1'),
      ]);

      for (let i = 0; i < rateLimitRules.connectorConsentMember.limit; i += 1) {
        const res = await ask(`/api/c/alpha/connector/consent?${params.toString()}`, {
          headers: { Cookie: leadHeaders.Cookie },
        });
        expect(res.status, `consent GET ${i + 1}`).toBe(200);
      }

      const beforeBlockedCount =
        (
          await env.DIRECTORY.prepare(
            "SELECT COUNT(*) AS n FROM connector_records WHERE key LIKE 'shown-to:%'",
          ).first<{ n: number }>()
        )?.n ?? 0;

      const blocked = await ask(`/api/c/alpha/connector/consent?${params.toString()}`, {
        headers: { Cookie: leadHeaders.Cookie },
      });
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
      expect(await blocked.json()).toMatchObject({ refused: 'tooManyRequests' });

      const afterBlockedCount =
        (
          await env.DIRECTORY.prepare(
            "SELECT COUNT(*) AS n FROM connector_records WHERE key LIKE 'shown-to:%'",
          ).first<{ n: number }>()
        )?.n ?? 0;
      expect(afterBlockedCount).toBe(beforeBlockedCount);

      // Another member in the same chapter is unaffected.
      const otherMember = await ask(`/api/c/alpha/connector/consent?${params.toString()}`, {
        headers: { Cookie: memberHeaders.Cookie },
      });
      expect(otherMember.status).toBe(200);
    },
  );
});
