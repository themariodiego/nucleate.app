import { describe, expect, it } from 'vitest';
import {
  maskSlackWebhookUrl,
  parseSlackWebhookUrl,
  slackConfigChangeSchema,
  slackTestRequestSchema,
  slackWebhookUrlSchema,
} from './slack';

const valid = 'https://hooks.slack.com/services/T0123ABC/B0456DEF/SecretToken9876543210';

describe('Slack webhook URL validation (SSRF defence)', () => {
  it('accepts canonical Slack incoming webhook URLs and trims surrounding spaces', () => {
    expect(parseSlackWebhookUrl(valid)).toBe(valid);
    expect(parseSlackWebhookUrl(`  ${valid}  `)).toBe(valid);
    expect(slackWebhookUrlSchema.parse(valid)).toBe(valid);
  });

  it.each([
    ['empty', ''],
    ['spaces', '   '],
    ['non-HTTPS', 'http://hooks.slack.com/services/T01/B02/Abc12345'],
    ['wrong host', 'https://evil.example/services/T01/B02/Abc12345'],
    ['subdomain lookalike', 'https://hooks.slack.com.evil.example/services/T01/B02/Abc12345'],
    ['suffix lookalike', 'https://evilhooks.slack.com/services/T01/B02/Abc12345'],
    ['localhost', 'https://localhost/services/T01/B02/Abc12345'],
    ['IPv4 literal', 'https://127.0.0.1/services/T01/B02/Abc12345'],
    ['IPv6 literal', 'https://[::1]/services/T01/B02/Abc12345'],
    ['metadata IP', 'https://169.254.169.254/services/T01/B02/Abc12345'],
    ['credentials', 'https://user:pass@hooks.slack.com/services/T01/B02/Abc12345'],
    ['username only', 'https://user@hooks.slack.com/services/T01/B02/Abc12345'],
    ['custom port', 'https://hooks.slack.com:8443/services/T01/B02/Abc12345'],
    ['explicit 443 port', 'https://hooks.slack.com:443/services/T01/B02/Abc12345'],
    ['query string', 'https://hooks.slack.com/services/T01/B02/Abc12345?foo=bar'],
    ['bare question mark', 'https://hooks.slack.com/services/T01/B02/Abc12345?'],
    ['hash fragment', 'https://hooks.slack.com/services/T01/B02/Abc12345#frag'],
    ['bare hash', 'https://hooks.slack.com/services/T01/B02/Abc12345#'],
    ['missing third segment', 'https://hooks.slack.com/services/T01/B02'],
    ['extra segment', 'https://hooks.slack.com/services/T01/B02/Abc12345/extra'],
    ['trailing slash', 'https://hooks.slack.com/services/T01/B02/Abc12345/'],
    ['wrong prefix', 'https://hooks.slack.com/workflows/T01/B02/Abc12345'],
    ['path traversal', 'https://hooks.slack.com/services/T01/../B02/Abc12345'],
    ['non-alphanumeric segment', 'https://hooks.slack.com/services/T01/B02/abc_def-123'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['too long', `https://hooks.slack.com/services/T01/B02/${'a'.repeat(250)}`],
  ])('rejects %s', (_, candidate) => {
    expect(parseSlackWebhookUrl(candidate)).toBeNull();
    const parsed = slackWebhookUrlSchema.safeParse(candidate);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toContain('https://hooks.slack.com/services/');
    }
  });
});

describe('maskSlackWebhookUrl', () => {
  it('masks team, bot and secret segments while never exposing the secret token', () => {
    const masked = maskSlackWebhookUrl(valid);
    expect(masked).toBe('https://hooks.slack.com/services/T0…/B0…/…3210');
    expect(masked).not.toContain('SecretToken');
  });

  it('fully hides short secret tokens', () => {
    expect(maskSlackWebhookUrl('https://hooks.slack.com/services/T1/B2/abcd')).toBe(
      'https://hooks.slack.com/services/…/…/••••',
    );
  });
});

describe('strict request schemas', () => {
  it('rejects unknown fields on config update and test requests', () => {
    expect(
      slackConfigChangeSchema.safeParse({ webhookUrl: valid, extraField: 'nope' }).success,
    ).toBe(false);
    expect(slackConfigChangeSchema.safeParse({}).success).toBe(false);
    expect(slackConfigChangeSchema.safeParse({ webhookUrl: null }).success).toBe(true);
    expect(slackTestRequestSchema.safeParse({ extra: true }).success).toBe(false);
    expect(slackTestRequestSchema.safeParse({}).success).toBe(true);
  });
});
