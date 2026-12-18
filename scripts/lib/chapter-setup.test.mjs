import { expect, test } from 'vitest';
import {
  auditChapterSetup,
  chapterCreateFlags,
  requiredWorkerSettings,
  starterContentTitles,
} from './chapter-setup.mjs';

test('README.md links directly to docs/CHAPTER_SETUP.md', () => {
  expect(auditChapterSetup().readmeLinked).toBe(true);
});

test('docs/CHAPTER_SETUP.md covers both setup paths, time budget and exact chapter:create flags', () => {
  const audit = auditChapterSetup();
  expect(audit.paths).toEqual({
    sharedDeployment: true,
    ownDeployment: true,
    timeBudgetUnder30Min: true,
  });
  expect(chapterCreateFlags()).toEqual(['--name', '--slug', '--country', '--lead', '--origin']);
  expect(
    chapterCreateFlags(
      "parseArgs({ options: { name: { type: 'string', short: 'n' }, slug: { type: 'string' } } })",
    ),
  ).toEqual(['--name', '--slug']);
  expect(audit.cliFlags.missing).toEqual([]);
});

test('docs/CHAPTER_SETUP.md documents every Worker binding, variable and secret in the codebase', () => {
  const required = requiredWorkerSettings();
  expect(required).toEqual(
    expect.arrayContaining([
      'APP_ORIGIN',
      'CHAPTER',
      'CLOUDFLARE_API_TOKEN',
      'DEMO_CODE',
      'DIRECTORY',
      'EMAIL_PROVIDER',
      'ENVIRONMENT',
      'OPERATOR_TOKEN',
      'RESEND_API_KEY',
      'RESEND_FROM',
      'SEED_TOKEN',
      'SESSION_SECRET',
      'SLACK_PROVIDER',
    ]),
  );
  expect(auditChapterSetup().settings.missing).toEqual([]);
});

test('docs/CHAPTER_SETUP.md names every account and its transparent cost', () => {
  const { accounts } = auditChapterSetup();
  expect(accounts.length).toBeGreaterThanOrEqual(7);
  expect(accounts.filter((entry) => !entry.documented)).toEqual([]);
});

test('docs/CHAPTER_SETUP.md lists every starter content item from starting-content.ts', () => {
  const titles = starterContentTitles();
  expect(titles.length).toBe(12); // 1 welcome playbook + 5 onboarding steps + 3 tasks + 3 templates
  expect(auditChapterSetup().starterContent.missing).toEqual([]);
});

test('docs/CHAPTER_SETUP.md includes EU residency, security checklist and no real personal data', () => {
  const audit = auditChapterSetup();
  expect(audit.security).toEqual({
    euResidency: true,
    separateAccountA24: true,
    domainPlanA25: true,
    domainNoteQ60: true,
    resendUsNoteQ19: true,
    productionDemoCheck: true,
  });
  expect(audit.leakedPersonalData).toEqual([]);
});
