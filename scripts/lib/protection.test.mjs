import { describe, expect, it } from 'vitest';
import { exitCodeOf, protectionOf, report, settings } from './protection.mjs';

/**
 * GitHub's answer to "which rules apply to this branch" when these rules do.
 * @param {string[]} types
 */
const rules = (...types) => ({
  status: 200,
  body: types.map((type) =>
    type === 'required_status_checks'
      ? { type, parameters: { required_status_checks: [{ context: 'Checks' }] } }
      : { type },
  ),
});
const everyRule = settings.map(({ rule }) => rule);
const planSays = 'Upgrade to GitHub Pro or make this repository public to enable this feature.';

describe('whether a branch is protected, from the rules GitHub says apply to it', () => {
  it('is on when every setting of the guide has its rule', () => {
    const protection = protectionOf(rules(...everyRule));
    expect(protection).toMatchObject({ state: 'on', on: everyRule });
    expect(exitCodeOf(protection)).toBe(0);
    expect(report('main', protection)).toMatch(/^On\. /m);
  });

  it('says, when all is on, what it did not read: who may bypass the rules', () => {
    const said = report('main', protectionOf(rules(...everyRule)));
    expect(said).toMatch(/^On\. GitHub refuses a change to main that does not come through/m);
    expect(said).toMatch(
      /^Not read: who may bypass these rules\. GitHub shows that list only to /m,
    );
    expect(said).toContain('README.md, “Protect main”');
    // It claimed more than it had read: that a change reaches the branch only one way.
    expect(said).not.toContain('only through a pull request');
  });

  it('is off when no rule applies, and says that a push is not refused', () => {
    const protection = protectionOf(rules());
    expect(protection).toMatchObject({ state: 'off', on: [] });
    expect(exitCodeOf(protection)).toBe(1);
    expect(report('main', protection)).toContain('pushed straight to main is not refused');
  });

  it('is partly on when a setting is missing, and names each setting as on or off', () => {
    const protection = protectionOf(rules('pull_request', 'deletion'));
    expect(protection.state).toBe('partly');
    expect(exitCodeOf(protection)).toBe(1);
    const said = report('main', protection);
    expect(said).toMatch(/^ {2}on {3}Require a pull request before merging$/m);
    expect(said).toMatch(/^ {2}off {2}Require status checks to pass: Checks$/m);
    expect(said).toMatch(/^ {2}off {2}Block force pushes$/m);
    expect(said).toMatch(/^ {2}on {3}Restrict deletions$/m);
  });

  it('does not count required status checks that leave out the project’s own check', () => {
    const others = { type: 'required_status_checks', parameters: { required_status_checks: [] } };
    expect(protectionOf({ status: 200, body: [others] }).on).toEqual([]);
  });

  it('is off, with GitHub’s own reason, when the plan does not offer protection', () => {
    const protection = protectionOf({ status: 403, body: { message: planSays } });
    expect(protection).toMatchObject({ state: 'not offered', on: [] });
    expect(exitCodeOf(protection)).toBe(1);
    const said = report('main', protection);
    expect(said).toContain(`“${planSays}”`);
    expect(said).toMatch(/^Off\. /m);
  });

  it.each([
    [401, 'Bad credentials'],
    [403, 'Resource not accessible by integration'],
    [404, 'Not Found'],
    [500, 'Server Error'],
  ])(
    'says it could not find out when GitHub answers %i, and not that it is off',
    (status, message) => {
      const protection = protectionOf({ status, body: { message } });
      expect(protection.state).toBe('unknown');
      expect(exitCodeOf(protection)).toBe(2);
      const said = report('main', protection);
      expect(said).toContain(`status ${status}`);
      expect(said).not.toMatch(/^ {2}(on|off) /m);
    },
  );

  it('does not take an answer of another shape for a list of rules', () => {
    expect(protectionOf({ status: 200, body: { message: 'surprise' } }).state).toBe('unknown');
  });
});
