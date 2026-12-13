import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  auditPilotReadiness,
  extractKnownQuestionRefs,
  inspectFindingsTable,
} from './pilot-readiness.mjs';
import {
  KNOWN_TOAST_PATHS,
  MAX_TOAST_LENGTH,
  auditWritingRules,
  catalogueFiles,
  checkStringRules,
  extractStringsFromSource,
} from './writing-rules.mjs';

test('all wording across apps/web/src/text*.ts and demo-door/words.ts follows docs/DESIGN.md §7', () => {
  const report = auditWritingRules();
  expect(report.filesAudited).toBeGreaterThanOrEqual(30);
  expect(report.stringsAudited).toBeGreaterThanOrEqual(2000);
  expect(report.toastsAudited).toBeGreaterThanOrEqual(200);
  expect(report.violations).toEqual([]);
  expect(report.ok).toBe(true);
});

test('every entry in KNOWN_TOAST_PATHS resolves to a real catalogue path', () => {
  const extractedPaths = new Set();
  for (const file of catalogueFiles()) {
    for (const entry of extractStringsFromSource(file, readFileSync(file, 'utf8'))) {
      extractedPaths.add(entry.path);
    }
  }
  const stale = Array.from(KNOWN_TOAST_PATHS).filter((path) => !extractedPaths.has(path));
  expect(stale).toEqual([]);
});

test('checkStringRules catches technical jargon, hype jargon, exclamations, emoji, tickets, shouting, bare actions and long toasts', () => {
  /**
   * @param {string} value
   * @param {Partial<import('./writing-rules.mjs').CatalogueEntry>} [overrides]
   * @returns {import('./writing-rules.mjs').CatalogueEntry}
   */
  const makeEntry = (value, overrides = {}) => ({
    file: 'apps/web/src/text/sample.ts',
    line: 10,
    path: 'sampleWords.msg',
    value,
    dynamic: false,
    isToast: false,
    ...overrides,
  });

  expect(
    checkStringRules(makeEntry('HTTP 500 server error from backend API')).map((v) => v.rule),
  ).toEqual(['no-jargon', 'no-jargon', 'no-jargon', 'no-jargon', 'no-jargon']);
  expect(checkStringRules(makeEntry('Leverage synergy and crush it')).map((v) => v.rule)).toEqual([
    'no-jargon',
    'no-jargon',
    'no-jargon',
  ]);
  expect(checkStringRules(makeEntry('Task approved!')).map((v) => v.rule)).toEqual([
    'no-exclamation',
  ]);
  expect(checkStringRules(makeEntry('Great job 🎉')).map((v) => v.rule)).toEqual(['no-emoji']);
  expect(checkStringRules(makeEntry('See NA-84 or Epic 12')).map((v) => v.rule)).toEqual([
    'no-ticket-id',
  ]);
  expect(checkStringRules(makeEntry('ERROR saving changes')).map((v) => v.rule)).toEqual([
    'no-shouting',
  ]);
  expect(checkStringRules(makeEntry('Submit')).map((v) => v.rule)).toEqual(['no-bare-action']);
  expect(checkStringRules(makeEntry('OK')).map((v) => v.rule)).toEqual(['no-bare-action']);

  const longToast = makeEntry('This toast message is much too long for a 320px phone.', {
    path: 'sampleWords.savedToast',
    isToast: true,
  });
  expect(longToast.value.length).toBeGreaterThan(MAX_TOAST_LENGTH);
  expect(checkStringRules(longToast).map((v) => v.rule)).toEqual(['toast-length']);
});

test('checkStringRules allows URL scheme hints, numeric 500 limits, and plain-English toasts <= 30 chars', () => {
  const entries = extractStringsFromSource(
    'apps/web/src/text/sample.ts',
    `
      export const sampleWords = {
        urlHint: 'Enter a link starting with https:// or http://.',
        sizeLimit: 'Keep spreadsheets under 500 KB.',
        savedToast: 'Organisation already exists.',
        action: 'Submit proposal',
      } as const;
    `,
  );
  expect(entries).toHaveLength(4);
  expect(entries.flatMap((entry) => checkStringRules(entry))).toEqual([]);
});

test('docs/UAT_SCRIPT.md and docs/reviews/na-84-pilot-findings.md cover all 3 roles, 4 devices (A28) and 0 unresolved defects', () => {
  const audit = auditPilotReadiness();
  expect(audit.script).toEqual({
    beforeYouStart: true,
    stagingUrl: true,
    demoInbox: true,
    demoAccounts: true,
    fourDeviceChecklist: true,
    timingLog: true,
    passingSection: true,
    memberSteps: 12,
    coordinatorSteps: 6,
    leadSteps: 10,
    feedbackQuestions: 5,
  });
  expect(audit.findings.missingStepRows).toEqual([]);
  expect(audit.findings.totalStepsCovered).toBe(28);
  expect(audit.findings.fixedCount).toBeGreaterThanOrEqual(7);
  expect(audit.findings.trackedCount).toBeGreaterThanOrEqual(1);
  expect(audit.unresolvedFindings).toEqual([]);
  expect(audit.invalidTrackedFindings).toEqual([]);
  expect(audit.leakedPersonalData).toEqual([]);
  expect(audit.ok).toBe(true);
});

test('inspectFindingsTable rejects Tracked findings without a real Q<n> or A<n> reference', () => {
  const knownRefs = extractKnownQuestionRefs(
    ['### Q153 · NA-84 · 2026-12-13', '### A28 · NA-75 · 2026-11-23'].join('\n'),
  );
  const sample = [
    '## 3. Findings Log (Fixed & Tracked)',
    '| ID | Area | Finding | Resolution | Status |',
    '| --- | --- | --- | --- | --- |',
    '| F1 | Copy | Fixed typo | Shortened | Fixed |',
    '| F2 | Onboarding | Lead-only | Logged as Q153 | Tracked |',
    '| F3 | Missing ref | Something open | Hand-waved without ID | Tracked |',
    '| F4 | Bogus ref | Something open | Cites nonexistent Q999 | Tracked |',
  ].join('\n');

  const result = inspectFindingsTable(sample, knownRefs);
  expect(result.unresolvedFindings).toEqual([]);
  expect(result.invalidTrackedFindings.map((item) => item.id)).toEqual(['F3', 'F4']);
});
