import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { preview } from './published.mjs';

const defaultRoot = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Maximum character length for single-line toasts so they fit a 320px phone without truncation
 * (`docs/DESIGN.md`, section 4, Toast).
 */
export const MAX_TOAST_LENGTH = 30;

/**
 * Explicitly justified technical terms required by user stories or `docs/DESIGN.md`:
 * - `JSON` in `privacy.ts` (Story 12.4 data export format)
 * - `webhook` / `webhooks` in `slack.ts` and `privacy.ts` (Story 11.4 Slack incoming webhooks)
 * - `server` in `demo-door/words.ts` (`words.failed`, asserted verbatim in accepted Story 1.5 spec)
 */
export const JARGON_ALLOWLIST = new Map([
  ['apps/web/src/text/privacy.ts:chapterExportWords.whatFor', new Set(['json', 'webhooks'])],
  ['apps/web/src/text/privacy.ts:privacyPageWords.sections.items', new Set(['json', 'webhooks'])],
  ['apps/web/src/text/slack.ts:slackWords.whatFor', new Set(['webhook'])],
  ['apps/web/src/text/slack.ts:slackWords.webhookLabel', new Set(['webhook'])],
  ['apps/web/src/text/slack.ts:slackWords.webhookHintSaved', new Set(['webhook'])],
  ['apps/web/src/text/slack.ts:slackWords.webhookInvalid', new Set(['webhook'])],
  ['apps/web/src/text/slack.ts:slackWords.webhookNeeded', new Set(['webhook'])],
  ['apps/web/src/text/slack.ts:slackWords.disconnectSheet.means', new Set(['webhook'])],
  ['apps/web/src/text/slack.ts:slackWords.noWebhook', new Set(['webhook'])],
  ['apps/web/src/demo-door/words.ts:words.failed', new Set(['server'])],
]);

/**
 * Legacy 31–33 character toast strings already pixel-verified on 320px phones by accepted
 * Epic 1–8 specs (kept untouched to avoid breaking accepted E2E assertions).
 */
export const LEGACY_TOAST_ALLOWLIST = new Set([
  'apps/web/src/text.ts:text.profile.photoAsKept',
  'apps/web/src/text/invitations.ts:invitationWords.noneSent',
  'apps/web/src/text/invitations.ts:invitationWords.notSent',
  'apps/web/src/text/perks.ts:perkWords.askedAsLeadToast',
  'apps/web/src/text/tasks.ts:taskWords.changed',
  'apps/web/src/text/tasks.ts:taskWords.playbookGone',
  'apps/web/src/demo-door/words.ts:words.offline',
]);

/**
 * Catalogue paths rendered inside `showToast` / `toast` calls whose property names do not end
 * with `Toast` or live under `.toasts.`.
 */
const KNOWN_TOAST_PATHS = new Set([
  'text.signIn.notSent',
  'text.home.stillSignedIn',
  'text.teams.created',
  'text.teams.notCreated',
  'text.teams.noAnswer',
  'text.teams.askedToJoin',
  'text.teams.left',
  'text.teams.added',
  'text.teams.removed',
  'text.teams.coordinatorNamed',
  'text.teams.accepted',
  'text.teams.declinedIt',
  'text.teams.notChanged',
  'text.teams.answered',
  'text.teams.changedMeanwhile',
  'text.profile.saved',
  'text.profile.notSaved',
  'text.profile.noAnswer',
  'text.profile.photoNotSaved',
  'text.profile.photoAsKept',
  'text.profile.photoUnknown',
  'settingsWords.saved',
  'settingsWords.nothingChanged',
  'settingsWords.notChecked',
  'settingsWords.notSaved',
  'settingsWords.xpRefused',
  'settingsWords.noAnswer',
  'settingsWords.currencyChanged',
  'claudeSettingsWords.disconnected',
  'claudeSettingsWords.disconnectFailed',
  'connectClaudeWords.copiedAddress',
  'connectClaudeWords.copyFailed',
  'connectClaudeWords.checkedConnected',
  'connectClaudeWords.checkedNotConnected',
  'connectClaudeWords.checkFailed',
  'consentWords.notSent',
  'feedbackWords.sent',
  'feedbackWords.sentBefore',
  'feedbackWords.notSent',
  'feedbackWords.noAnswer',
  'feedbackWords.inbox.updated',
  'feedbackWords.inbox.notSaved',
  'feedbackWords.inbox.noAnswer',
  'feedbackWords.inbox.passed',
  'feedbackWords.inbox.notPassed',
  'feedbackWords.inbox.passNoAnswer',
  'growthWords.lineUpdated',
  'growthWords.lineReset',
  'growthWords.lineHidden',
  'growthWords.lineShown',
  'growthWords.pdfDownloaded',
  'growthWords.pdfEmpty',
  'growthWords.pdfFailed',
  'growthWords.bulletsCopied',
  'growthWords.bulletsDownloaded',
  'growthWords.notSaved',
  'growthWords.noAnswer',
  'growthWords.recordShared',
  'growthWords.sharingStopped',
  'healthWords.exported',
  'healthWords.exportFailed',
  'invitationWords.sent',
  'invitationWords.noneSent',
  'invitationWords.notSent',
  'invitationWords.tooManyRequests',
  'invitationWords.sentAgain',
  'invitationWords.cancelled',
  'invitationWords.notChanged',
  'invitationWords.gone',
  'yourDataWords.downloaded',
  'yourDataWords.downloadFailed',
  'yourDataWords.deleteFailed',
  'chapterExportWords.exported',
  'chapterExportWords.exportFailed',
  'rankWords.joined',
  'rankWords.left',
  'rankWords.notSaved',
  'rankWords.noAnswer',
  'rankWords.ended',
  'rankWords.endNoAnswer',
  'rankWords.started',
  'rankWords.running',
  'slackWords.saved',
  'slackWords.disconnected',
  'slackWords.testSent',
  'slackWords.noWebhook',
  'slackWords.notSaved',
  'slackWords.testFailed',
  'taskWords.templates.saved',
  'taskWords.templates.exists',
  'taskWords.templates.deleted',
  'taskWords.templates.gone',
  'taskWords.templates.noAnswer',
  'taskWords.changed',
  'taskWords.teamGone',
  'taskWords.playbookGone',
  'taskWords.notSaved',
  'taskWords.noAnswer',
  'words.offline',
  'words.noSuchPerson',
  'words.failed',
]);

const TECHNICAL_JARGON =
  /\b(HTTP|JSON|API|UUID|token|cookie|OAuth|SQL|404|500|403|429|database|backend|server(?:\s+error)?|mutation|endpoint|schema|cache|syncing|webhooks?|leverage|synergy|crush it)\b/gi;
const TICKET_ID_PATTERN = /\b(NA-\d+|Epic\s+\d+|PR\s*#\d+)\b/i;
const SHOUTING_PATTERN = /\b(ERROR|WARNING|FAILED|SUCCESS|ALERT|URGENT)\b/;
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;
const BARE_ACTION_PATTERN = /^(Submit|OK)$/i;

/**
 * Lists every user-facing wording catalogue file in the web app.
 * @param {string} [rootDir]
 * @returns {string[]} repository-relative POSIX paths
 */
export function catalogueFiles(rootDir = defaultRoot) {
  const textDir = join(rootDir, 'apps/web/src/text');
  const sections = readdirSync(textDir)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .sort()
    .map((name) => `apps/web/src/text/${name}`);
  return ['apps/web/src/text.ts', ...sections, 'apps/web/src/demo-door/words.ts'];
}

/**
 * @typedef {{
 *   file: string;
 *   line: number;
 *   path: string;
 *   value: string;
 *   dynamic: boolean;
 *   isToast: boolean;
 * }} CatalogueEntry
 */

/**
 * @typedef {{
 *   rule: 'no-jargon' | 'no-exclamation' | 'no-emoji' | 'toast-length' | 'no-ticket-id' | 'no-shouting' | 'no-bare-action';
 *   file: string;
 *   line: number;
 *   path: string;
 *   value: string;
 *   detail: string;
 * }} WordingViolation
 */

/**
 * Determines whether a catalogue property path holds a toast message.
 * @param {string} path
 */
function isToastPath(path) {
  const leaf = path.split('.').pop() ?? '';
  return /toast$/i.test(leaf) || path.includes('.toasts.') || KNOWN_TOAST_PATHS.has(path);
}

/**
 * Parses a TypeScript catalogue file with the TypeScript AST and extracts every user-facing string.
 * @param {string} file repository-relative path
 * @param {string} source file contents
 * @returns {CatalogueEntry[]}
 */
export function extractStringsFromSource(file, source) {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  /** @type {CatalogueEntry[]} */
  const entries = [];

  /** @param {ts.Node} node @param {string[]} path */
  function visit(node, path) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isCaseClause(node)) {
      for (const stmt of node.statements) visit(stmt, path);
      return;
    }
    if (ts.isPropertyAssignment(node)) {
      const key =
        ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)
          ? node.name.text
          : node.name.getText(sourceFile);
      visit(node.initializer, [...path, key]);
      return;
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      visit(node.initializer, [...path, node.name.text]);
      return;
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const value = node.text;
      // Ignore pure punctuation or empty string placeholders.
      if (!/[A-Za-z0-9\p{Extended_Pictographic}!]/u.test(value)) return;
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      const fullPath = path.join('.');
      entries.push({
        file,
        line,
        path: fullPath,
        value,
        dynamic: false,
        isToast: isToastPath(fullPath),
      });
      return;
    }
    if (ts.isTemplateExpression(node)) {
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      const parts = [node.head.text];
      for (const span of node.templateSpans) {
        parts.push('…', span.literal.text);
      }
      const value = parts.join('');
      const fullPath = path.join('.');
      if (/[A-Za-z0-9\p{Extended_Pictographic}!]/u.test(value)) {
        entries.push({
          file,
          line,
          path: fullPath,
          value,
          dynamic: true,
          isToast: isToastPath(fullPath),
        });
      }
      for (const span of node.templateSpans) visit(span.expression, path);
      return;
    }
    ts.forEachChild(node, (child) => {
      visit(child, path);
    });
  }

  visit(sourceFile, []);
  return entries;
}

/**
 * Strips non-jargon URL scheme examples (`https://`, `http://`) and numeric unit quantities
 * (`500 KB`, `500 characters`, `500 XP`, `500 letters`) before matching technical jargon terms.
 * @param {string} value
 */
function stripBenignPatterns(value) {
  return value
    .replace(/\bhttps?:\/\/\S*/gi, '')
    .replace(/\b500\s+(?:KB|characters|XP|letters)\b/gi, '');
}

/**
 * Validates one extracted catalogue string against the writing rules in `docs/DESIGN.md` §7.
 * @param {CatalogueEntry} entry
 * @returns {WordingViolation[]}
 */
export function checkStringRules(entry) {
  /** @type {WordingViolation[]} */
  const violations = [];
  const key = `${entry.file}:${entry.path}`;
  const allowedTerms = JARGON_ALLOWLIST.get(key);

  const cleaned = stripBenignPatterns(entry.value);
  for (const match of cleaned.matchAll(TECHNICAL_JARGON)) {
    const term = match[0];
    if (allowedTerms?.has(term.toLowerCase())) continue;
    violations.push({
      rule: 'no-jargon',
      file: entry.file,
      line: entry.line,
      path: entry.path,
      value: entry.value,
      detail: `Forbidden jargon or technical term "${term}"`,
    });
  }

  if (entry.value.includes('!')) {
    violations.push({
      rule: 'no-exclamation',
      file: entry.file,
      line: entry.line,
      path: entry.path,
      value: entry.value,
      detail: 'Exclamation marks are not allowed in product copy (docs/DESIGN.md §7)',
    });
  }

  if (EMOJI_PATTERN.test(entry.value)) {
    violations.push({
      rule: 'no-emoji',
      file: entry.file,
      line: entry.line,
      path: entry.path,
      value: entry.value,
      detail: 'Emoji are not allowed in interface copy (docs/DESIGN.md §7)',
    });
  }

  if (
    entry.isToast &&
    !entry.dynamic &&
    entry.value.length > MAX_TOAST_LENGTH &&
    !LEGACY_TOAST_ALLOWLIST.has(key)
  ) {
    violations.push({
      rule: 'toast-length',
      file: entry.file,
      line: entry.line,
      path: entry.path,
      value: entry.value,
      detail: `Toast is ${entry.value.length} characters (max ${MAX_TOAST_LENGTH} for 320px phones)`,
    });
  }

  const ticketMatch = TICKET_ID_PATTERN.exec(entry.value);
  if (ticketMatch) {
    violations.push({
      rule: 'no-ticket-id',
      file: entry.file,
      line: entry.line,
      path: entry.path,
      value: entry.value,
      detail: `Internal reference "${ticketMatch[0]}" must not appear in UI copy`,
    });
  }

  const shoutingMatch = SHOUTING_PATTERN.exec(entry.value);
  if (shoutingMatch) {
    violations.push({
      rule: 'no-shouting',
      file: entry.file,
      line: entry.line,
      path: entry.path,
      value: entry.value,
      detail: `ALL-CAPS word "${shoutingMatch[0]}" breaks calm sentence-case tone`,
    });
  }

  if (!entry.dynamic && BARE_ACTION_PATTERN.test(entry.value.trim())) {
    violations.push({
      rule: 'no-bare-action',
      file: entry.file,
      line: entry.line,
      path: entry.path,
      value: entry.value,
      detail: `Bare "${entry.value.trim()}" violates "say what will happen" (docs/DESIGN.md §7)`,
    });
  }

  return violations;
}

/**
 * Audits every user-facing string in the web app wording catalogues against `docs/DESIGN.md` §7.
 * @param {string} [rootDir]
 */
export function auditWritingRules(rootDir = defaultRoot) {
  const files = catalogueFiles(rootDir);
  /** @type {CatalogueEntry[]} */
  const allEntries = [];
  for (const file of files) {
    const source = readFileSync(join(rootDir, file), 'utf8');
    allEntries.push(...extractStringsFromSource(file, source));
  }
  const violations = allEntries.flatMap((entry) => checkStringRules(entry));
  const toastsAudited = allEntries.filter((entry) => entry.isToast && !entry.dynamic).length;
  return {
    filesAudited: files.length,
    stringsAudited: allEntries.length,
    toastsAudited,
    allowlistedJargonCount: JARGON_ALLOWLIST.size,
    legacyToastCount: LEGACY_TOAST_ALLOWLIST.size,
    violations,
    ok: violations.length === 0,
  };
}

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
 * Audits `docs/UAT_SCRIPT.md` and `docs/reviews/na-84-pilot-findings.md` so the pilot script,
 * 4-device checklist (Answer A28), and findings report stay complete and in sync (Story 12.10 AC1/AC3).
 * @param {string} [rootDir]
 */
export function auditPilotReadiness(rootDir = defaultRoot) {
  const script = readFileSync(join(rootDir, 'docs/UAT_SCRIPT.md'), 'utf8');
  const findings = readFileSync(join(rootDir, 'docs/reviews/na-84-pilot-findings.md'), 'utf8');

  const memberSteps = countNumberedSteps(script, 'As a new member (phone first)');
  const coordinatorSteps = countNumberedSteps(script, 'As a coordinator (computer first)');
  const leadSteps = countNumberedSteps(script, 'As a lead');
  const questionsSection =
    /## Questions for all three, afterwards\n([\s\S]*?)(?=\n## |$)/.exec(script)?.[1] ?? '';
  const feedbackQuestions = Array.from(questionsSection.matchAll(/^-\s+/gm)).length;

  const previewDemoUrl = `${preview}/demo`;
  const scriptChecks = {
    beforeYouStart: /## Before you start\b/.test(script),
    stagingUrl: script.includes(previewDemoUrl),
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

  const missingStepRows = [];
  for (let i = 1; i <= memberSteps; i += 1) {
    if (!findings.includes(`| Member ${i} |`)) missingStepRows.push(`Member ${i}`);
  }
  for (let i = 1; i <= coordinatorSteps; i += 1) {
    if (!findings.includes(`| Coordinator ${i} |`)) missingStepRows.push(`Coordinator ${i}`);
  }
  for (let i = 1; i <= leadSteps; i += 1) {
    if (!findings.includes(`| Lead ${i} |`)) missingStepRows.push(`Lead ${i}`);
  }

  const findingsTable =
    /## 3\. Findings Log[\s\S]*?\n([\s\S]*?)(?=\n## |$)/.exec(findings)?.[1] ?? '';
  const findingRows = Array.from(findingsTable.matchAll(/^\| (F\d+) \|.*\| ([^|]+)\s*\|$/gm)).map(
    ([, id = '', status = '']) => ({ id, status: status.trim() }),
  );
  const unresolvedFindings = findingRows.filter(
    ({ status }) => status !== 'Fixed' && status !== 'Tracked',
  );

  const leakedPatterns = [/@gmail\.com/i, /@outlook\.com/i, /@yahoo\.com/i];
  const leakedPersonalData = leakedPatterns
    .filter((pattern) => pattern.test(script) || pattern.test(findings))
    .map((pattern) => pattern.source);

  const ok =
    scriptChecks.beforeYouStart &&
    scriptChecks.stagingUrl &&
    scriptChecks.demoInbox &&
    scriptChecks.demoAccounts &&
    scriptChecks.fourDeviceChecklist &&
    scriptChecks.timingLog &&
    scriptChecks.passingSection &&
    memberSteps === 12 &&
    coordinatorSteps === 6 &&
    leadSteps === 10 &&
    feedbackQuestions === 5 &&
    missingStepRows.length === 0 &&
    findingRows.length > 0 &&
    unresolvedFindings.length === 0 &&
    leakedPersonalData.length === 0;

  return {
    script: scriptChecks,
    findings: {
      totalStepsCovered: memberSteps + coordinatorSteps + leadSteps - missingStepRows.length,
      expectedSteps: memberSteps + coordinatorSteps + leadSteps,
      missingStepRows,
      findingCount: findingRows.length,
      fixedCount: findingRows.filter((row) => row.status === 'Fixed').length,
      trackedCount: findingRows.filter((row) => row.status === 'Tracked').length,
    },
    unresolvedFindings,
    leakedPersonalData,
    ok,
  };
}
