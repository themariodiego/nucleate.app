import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from './published.mjs';

const defaultRoot = fileURLToPath(new URL('../..', import.meta.url));
const LEAKED_EMAIL_PATTERNS = [/@gmail\.com/i, /@outlook\.com/i, /@yahoo\.com/i];

/**
 * Counts numbered steps (`1. ...`) inside a Markdown section headed by `heading`.
 * @param {string} markdown
 * @param {string} heading
 */
function countNumberedSteps(markdown, heading) {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const section = new RegExp(`## ${escaped}\\n([\\s\\S]*?)(?=\\n## |$)`).exec(markdown)?.[1] ?? '';
  return Array.from(section.matchAll(/^\d+\.\s+/gm)).length;
}

/**
 * Extracts all defined question (`Q<n>`) and answer (`A<n>`) headings from `docs/handoff/questions.md`.
 * @param {string} questionsMarkdown
 */
export function extractKnownQuestionRefs(questionsMarkdown) {
  return new Set(
    Array.from(questionsMarkdown.matchAll(/^### ((?:Q|A)\d+)\b/gm), ([, ref = '']) => ref),
  );
}

/**
 * Checks required sections and step counts in `docs/UAT_SCRIPT.md`.
 * @param {string} script
 */
function inspectScript(script) {
  const memberSteps = countNumberedSteps(script, 'As a new member (phone first)');
  const coordinatorSteps = countNumberedSteps(script, 'As a coordinator (computer first)');
  const leadSteps = countNumberedSteps(script, 'As a lead');
  const questionsSection =
    /## Questions for all three, afterwards\n([\s\S]*?)(?=\n## |$)/.exec(script)?.[1] ?? '';
  const feedbackQuestions = Array.from(questionsSection.matchAll(/^-\s+/gm)).length;

  return {
    beforeYouStart: /## Before you start\b/.test(script),
    stagingUrl: script.includes(`${preview}/demo`),
    demoInbox: script.includes(`${preview}/demo/inbox`),
    demoAccounts:
      script.includes('alpha.lead@nucleate.test') &&
      script.includes('alpha.coordinator@nucleate.test') &&
      script.includes('alpha.member1@nucleate.test'),
    fourDeviceChecklist:
      /## Four-device install checklist/i.test(script) &&
      /\bWindows\b/.test(script) &&
      /\bMac\b/.test(script) &&
      /\bAndroid\b/.test(script) &&
      /\biPhone\b/.test(script) &&
      script.includes('A28'),
    timingLog: /## Timing & findings log/i.test(script),
    passingSection: /## Passing\b/.test(script),
    memberSteps,
    coordinatorSteps,
    leadSteps,
    feedbackQuestions,
  };
}

/**
 * Validates findings rows and verifies every `Tracked` finding cites a real `Q<n>` or `A<n>`
 * heading from `docs/handoff/questions.md`.
 * @param {string} findings
 * @param {Set<string>} knownRefs
 */
export function inspectFindingsTable(findings, knownRefs) {
  const table = /## 3\. Findings Log[\s\S]*?\n([\s\S]*?)(?=\n## |$)/.exec(findings)?.[1] ?? '';
  const rows = Array.from(table.matchAll(/^\| (F\d+) \|.*\| ([^|]+)\s*\|$/gm)).map((match) => ({
    id: match[1] ?? '',
    status: (match[2] ?? '').trim(),
    line: match[0],
  }));

  const unresolvedFindings = rows
    .filter(({ status }) => status !== 'Fixed' && status !== 'Tracked')
    .map(({ id, status }) => ({ id, status }));

  const invalidTrackedFindings = [];
  for (const row of rows) {
    if (row.status !== 'Tracked') continue;
    const citedRefs = Array.from(row.line.matchAll(/\b((?:Q|A)\d+)\b/g), ([, ref = '']) => ref);
    const unknownRefs = citedRefs.filter((ref) => !knownRefs.has(ref));
    if (citedRefs.length === 0) {
      invalidTrackedFindings.push({
        id: row.id,
        refs: [],
        reason: 'Tracked finding must cite a Q<n> or A<n> reference from docs/handoff/questions.md',
      });
    } else if (unknownRefs.length > 0) {
      invalidTrackedFindings.push({
        id: row.id,
        refs: unknownRefs,
        reason: `Cited reference(s) not found in docs/handoff/questions.md: ${unknownRefs.join(', ')}`,
      });
    }
  }

  return {
    findingCount: rows.length,
    fixedCount: rows.filter((row) => row.status === 'Fixed').length,
    trackedCount: rows.filter((row) => row.status === 'Tracked').length,
    unresolvedFindings,
    invalidTrackedFindings,
  };
}

/**
 * Finds any script step rows missing from `docs/reviews/na-84-pilot-findings.md`.
 * @param {string} findings
 * @param {{ memberSteps: number; coordinatorSteps: number; leadSteps: number }} counts
 */
function findMissingStepRows(findings, counts) {
  const missing = [];
  const roles = [
    ['Member', counts.memberSteps],
    ['Coordinator', counts.coordinatorSteps],
    ['Lead', counts.leadSteps],
  ];
  for (const [label, count] of roles) {
    for (let i = 1; i <= Number(count); i += 1) {
      if (!findings.includes(`| ${label} ${i} |`)) missing.push(`${label} ${i}`);
    }
  }
  return missing;
}

/**
 * Audits `docs/UAT_SCRIPT.md`, `docs/reviews/na-84-pilot-findings.md`, and `docs/handoff/questions.md`
 * so the pilot script, 4-device checklist (Answer A28), and findings report stay complete and
 * honestly tracked (Story 12.10 AC1/AC3).
 * @param {string} [rootDir]
 */
export function auditPilotReadiness(rootDir = defaultRoot) {
  const script = readFileSync(join(rootDir, 'docs/UAT_SCRIPT.md'), 'utf8');
  const findings = readFileSync(join(rootDir, 'docs/reviews/na-84-pilot-findings.md'), 'utf8');
  const questions = readFileSync(join(rootDir, 'docs/handoff/questions.md'), 'utf8');

  const scriptChecks = inspectScript(script);
  const missingStepRows = findMissingStepRows(findings, scriptChecks);
  const knownRefs = extractKnownQuestionRefs(questions);
  const tableChecks = inspectFindingsTable(findings, knownRefs);
  const leakedPersonalData = LEAKED_EMAIL_PATTERNS.filter(
    (pattern) => pattern.test(script) || pattern.test(findings),
  ).map((pattern) => pattern.source);

  const expectedSteps =
    scriptChecks.memberSteps + scriptChecks.coordinatorSteps + scriptChecks.leadSteps;
  const ok =
    scriptChecks.beforeYouStart &&
    scriptChecks.stagingUrl &&
    scriptChecks.demoInbox &&
    scriptChecks.demoAccounts &&
    scriptChecks.fourDeviceChecklist &&
    scriptChecks.timingLog &&
    scriptChecks.passingSection &&
    scriptChecks.memberSteps === 12 &&
    scriptChecks.coordinatorSteps === 6 &&
    scriptChecks.leadSteps === 10 &&
    scriptChecks.feedbackQuestions === 5 &&
    missingStepRows.length === 0 &&
    tableChecks.findingCount > 0 &&
    tableChecks.unresolvedFindings.length === 0 &&
    tableChecks.invalidTrackedFindings.length === 0 &&
    leakedPersonalData.length === 0;

  return {
    script: scriptChecks,
    findings: {
      totalStepsCovered: expectedSteps - missingStepRows.length,
      expectedSteps,
      missingStepRows,
      findingCount: tableChecks.findingCount,
      fixedCount: tableChecks.fixedCount,
      trackedCount: tableChecks.trackedCount,
    },
    unresolvedFindings: tableChecks.unresolvedFindings,
    invalidTrackedFindings: tableChecks.invalidTrackedFindings,
    leakedPersonalData,
    ok,
  };
}
