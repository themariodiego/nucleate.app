import { describe, expect, it } from 'vitest';
import {
  feedbackDraftSchema,
  feedbackKinds,
  feedbackLimits,
  feedbackPageSchema,
  feedbackStatuses,
  handleFeedbackSchema,
  leadFeedbackListSchema,
  newFeedbackSchema,
  normalizeFeedbackPage,
} from './feedback';

const sample = {
  clientId: '11111111-1111-4111-8111-111111111111',
  kind: 'idea' as const,
  body: 'Add a shortcut to open Focus quickly.',
  page: '/alpha/board',
  appVersion: '0.1.0',
  shareNameWithMaintainers: false,
};

describe('feedback schemas (story 10.1)', () => {
  it('accepts all three feedback kinds and trims outer whitespace', () => {
    for (const kind of feedbackKinds) {
      const parsed = newFeedbackSchema.parse({
        ...sample,
        kind,
        body: '  Helpful detail\nwith a second line.  ',
        page: ' /alpha/events ',
        appVersion: ' 0.1.0 ',
      });
      expect(parsed.kind).toBe(kind);
      expect(parsed.body).toBe('Helpful detail\nwith a second line.');
      expect(parsed.page).toBe('/alpha/events');
      expect(parsed.appVersion).toBe('0.1.0');
    }
    expect(feedbackStatuses).toEqual(['new', 'planned', 'done', 'not_now']);
  });

  it('defaults shareNameWithMaintainers to false and rejects unknown fields', () => {
    const withoutShare = {
      clientId: sample.clientId,
      kind: sample.kind,
      body: sample.body,
      page: sample.page,
      appVersion: sample.appVersion,
    };
    expect(newFeedbackSchema.parse(withoutShare).shareNameWithMaintainers).toBe(false);
    expect(newFeedbackSchema.safeParse({ ...sample, status: 'done' }).success).toBe(false);
    expect(newFeedbackSchema.safeParse({ ...sample, extra: true }).success).toBe(false);
  });

  it('rejects empty, overlong, or malformed inputs', () => {
    expect(newFeedbackSchema.safeParse({ ...sample, clientId: 'not-a-uuid' }).success).toBe(false);
    expect(newFeedbackSchema.safeParse({ ...sample, kind: 'complaint' }).success).toBe(false);
    expect(newFeedbackSchema.safeParse({ ...sample, body: '   ' }).success).toBe(false);
    expect(
      newFeedbackSchema.safeParse({ ...sample, body: 'a'.repeat(feedbackLimits.body + 1) }).success,
    ).toBe(false);
    expect(newFeedbackSchema.safeParse({ ...sample, appVersion: '' }).success).toBe(false);
    expect(newFeedbackSchema.safeParse({ ...sample, appVersion: '0.1.0\ninjected' }).success).toBe(
      false,
    );
    expect(
      newFeedbackSchema.safeParse({
        ...sample,
        appVersion: '1'.repeat(feedbackLimits.appVersion + 1),
      }).success,
    ).toBe(false);
  });

  it('accepts only safe in-app paths and normalizes invalid ones to the fallback', () => {
    expect(feedbackPageSchema.safeParse('/alpha/board').success).toBe(true);
    expect(feedbackPageSchema.safeParse('/alpha/task/abc-123').success).toBe(true);
    for (const bad of [
      '',
      'alpha/board',
      '//evil.example/phish',
      'https://evil.example',
      'javascript:alert(1)',
      '/alpha/board with space',
      '/alpha/board\nline',
      '/' + 'a'.repeat(feedbackLimits.page),
    ]) {
      expect(feedbackPageSchema.safeParse(bad).success, bad).toBe(false);
      expect(normalizeFeedbackPage(bad, '/alpha/feedback')).toBe('/alpha/feedback');
    }
    expect(normalizeFeedbackPage('/alpha/growth', '/alpha/feedback')).toBe('/alpha/growth');
    expect(normalizeFeedbackPage(undefined, '/alpha/feedback')).toBe('/alpha/feedback');
  });

  it('constrains feedbackDraftSchema.submissionId to empty string or a valid UUID', () => {
    const base = { kind: 'idea' as const, body: 'Draft text', shareNameWithMaintainers: false };
    expect(feedbackDraftSchema.safeParse({ ...base, submissionId: '' }).success).toBe(true);
    expect(feedbackDraftSchema.safeParse({ ...base, submissionId: sample.clientId }).success).toBe(
      true,
    );
    expect(feedbackDraftSchema.safeParse({ ...base, submissionId: 'not-a-uuid' }).success).toBe(
      false,
    );
  });
});

describe('lead feedback triage schemas (story 10.2)', () => {
  it('accepts all four statuses, trims replies, turns blank replies into null, and rejects extras or overlong replies', () => {
    for (const status of feedbackStatuses) {
      expect(handleFeedbackSchema.parse({ status, reply: '  Thanks for sharing!  ' })).toEqual({
        status,
        reply: 'Thanks for sharing!',
      });
      expect(handleFeedbackSchema.parse({ status, reply: '   ' })).toEqual({
        status,
        reply: null,
      });
      expect(handleFeedbackSchema.parse({ status, reply: null })).toEqual({
        status,
        reply: null,
      });
    }
    expect(handleFeedbackSchema.safeParse({ status: 'archived', reply: null }).success).toBe(false);
    expect(
      handleFeedbackSchema.safeParse({
        status: 'planned',
        reply: 'x'.repeat(feedbackLimits.reply + 1),
      }).success,
    ).toBe(false);
    expect(
      handleFeedbackSchema.safeParse({ status: 'done', reply: null, extra: 'no' }).success,
    ).toBe(false);
  });

  it('validates lead feedback inbox list items with sender and maintainer fields', () => {
    const parsed = leadFeedbackListSchema.parse({
      memberId: 'member-1',
      timeZone: 'Europe/Copenhagen',
      items: [
        {
          id: 'fb-1',
          kind: 'problem',
          body: 'Button overlaps on phone.',
          page: '/alpha/board',
          appVersion: '0.1.0',
          status: 'planned',
          reply: 'Fixing this week.',
          repliedAt: '2037-03-26T12:05:00.000Z',
          repliedByName: 'Greta Example',
          senderName: 'Nora Example',
          shareNameWithMaintainers: false,
          passedToMaintainersAt: null,
          createdAt: '2037-03-26T12:00:00.000Z',
        },
      ],
    });
    expect(parsed.items[0]?.senderName).toBe('Nora Example');
    expect(parsed.items[0]?.passedToMaintainersAt).toBeNull();
  });
});
