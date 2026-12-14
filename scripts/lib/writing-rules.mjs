import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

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
const TOAST_PATHS_BY_PREFIX = {
  'text.signIn': 'notSent',
  'text.home': 'stillSignedIn',
  'text.teams':
    'created notCreated noAnswer askedToJoin left added removed coordinatorNamed accepted declinedIt notChanged answered changedMeanwhile',
  'text.profile': 'saved notSaved noAnswer photoNotSaved photoAsKept photoUnknown',
  settingsWords: 'saved nothingChanged notChecked notSaved xpRefused noAnswer currencyChanged',
  claudeSettingsWords: 'disconnected disconnectFailed',
  connectClaudeWords: 'copiedAddress copyFailed checkedConnected checkedNotConnected checkFailed',
  consentWords: 'notSent',
  feedbackWords: 'sent sentBefore notSent noAnswer',
  'feedbackWords.inbox': 'updated notSaved noAnswer passed notPassed passNoAnswer',
  fileLinkWords: 'added renamed removed notSaved noAnswer notAllowed',
  'focusWords.ended': 'recorded shared short',
  'focusWords.week': 'goalSaved goalNotSaved',
  goalWords: 'added updated deleted taskLinked taskUnlinked notSaved noAnswer',
  growthWords:
    'lineUpdated lineReset lineHidden lineShown pdfDownloaded pdfEmpty pdfFailed bulletsCopied bulletsDownloaded notSaved noAnswer recordShared sharingStopped',
  healthWords: 'exported exportFailed',
  invitationWords: 'sent noneSent notSent tooManyRequests sentAgain cancelled notChanged gone',
  oneOnOneWords: 'notSaved plannedBefore alreadyTask holdLimit notLead',
  opportunityWords: 'posted postedBefore closingPast notSaved noAnswer',
  peopleWords: 'membershipRemoved lastLead gone notALead notChanged noAnswer',
  'peopleWords.changed': 'role paused active removed',
  perkWords: 'confirmed notQualified notSaved noAnswer',
  'perkWords.form': 'listed noAnswer listedBefore',
  yourDataWords: 'downloaded downloadFailed deleteFailed',
  chapterExportWords: 'exported exportFailed',
  rankWords: 'joined left notSaved noAnswer ended endNoAnswer',
  'rankWords.start': 'started noAnswer running',
  slackWords: 'saved disconnected testSent noWebhook notSaved testFailed',
  taskWords:
    'claimed givenBack sent approved sentBack notMoved published draftSaved suggested declined changed teamGone playbookGone notSaved noAnswer',
  'taskWords.nudge': 'kept snoozed',
  'taskWords.templates': 'saved exists deleted gone noAnswer',
  'taskWords.activity': 'added saved savedEarlier deleted notKept noAnswer gone',
  'xpWords.correct': 'notSaved noAnswer alreadySaved',
  words: 'offline noSuchPerson failed',
};

export const KNOWN_TOAST_PATHS = new Set(
  Object.entries(TOAST_PATHS_BY_PREFIX).flatMap(([prefix, keys]) =>
    keys.split(' ').map((key) => `${prefix}.${key}`),
  ),
);

const TECHNICAL_JARGON =
  /\b(HTTP|JSON|API|UUID|token|cookie|OAuth|SQL|404|500|403|429|database|backend|server(?:\s+error)?|mutation|endpoint|schema|cache|syncing|webhooks?|leverage|synergy|crush it)\b/gi;
const TICKET_ID_PATTERN = /\b(NA-\d+|Epic\s+\d+|PR\s*#\d+)\b/i;
const SHOUTING_PATTERN = /\b(ERROR|WARNING|FAILED|SUCCESS|ALERT|URGENT)\b/;
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;
const BARE_ACTION_PATTERN = /^(Submit|OK)$/i;
const MEANINGFUL_TEXT = /[A-Za-z0-9\p{Extended_Pictographic}!]/u;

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

/** @param {string} path */
function isToastPath(path) {
  const leaf = path.split('.').pop() ?? '';
  return /toast$/i.test(leaf) || path.includes('.toasts.') || KNOWN_TOAST_PATHS.has(path);
}

/**
 * Builds a catalogue entry for a literal or template string node.
 * @param {ts.SourceFile} sourceFile
 * @param {ts.Node} node
 * @param {string} file
 * @param {string[]} path
 * @param {string} value
 * @param {boolean} dynamic
 * @returns {CatalogueEntry | null}
 */
function buildEntry(sourceFile, node, file, path, value, dynamic) {
  if (!MEANINGFUL_TEXT.test(value)) return null;
  const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
  const fullPath = path.join('.');
  return { file, line, path: fullPath, value, dynamic, isToast: isToastPath(fullPath) };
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
      const entry = buildEntry(sourceFile, node, file, path, node.text, false);
      if (entry) entries.push(entry);
      return;
    }
    if (ts.isTemplateExpression(node)) {
      const text = [
        node.head.text,
        ...node.templateSpans.flatMap((s) => ['…', s.literal.text]),
      ].join('');
      const entry = buildEntry(sourceFile, node, file, path, text, true);
      if (entry) entries.push(entry);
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

/** @param {string} value */
function stripBenignPatterns(value) {
  return value
    .replace(/\bhttps?:\/\/\S*/gi, '')
    .replace(/\b500\s+(?:KB|characters|XP|letters)\b/gi, '');
}

/**
 * Checks a single catalogue entry for disallowed jargon terms.
 * @param {CatalogueEntry} entry
 * @param {string} key
 * @returns {WordingViolation[]}
 */
function checkJargon(entry, key) {
  const allowedTerms = JARGON_ALLOWLIST.get(key);
  /** @type {WordingViolation[]} */
  const found = [];
  for (const match of stripBenignPatterns(entry.value).matchAll(TECHNICAL_JARGON)) {
    const term = match[0];
    if (allowedTerms?.has(term.toLowerCase())) continue;
    found.push({
      rule: 'no-jargon',
      file: entry.file,
      line: entry.line,
      path: entry.path,
      value: entry.value,
      detail: `Forbidden jargon or technical term "${term}"`,
    });
  }
  return found;
}

/**
 * Validates one extracted catalogue string against the writing rules in `docs/DESIGN.md` §7.
 * @param {CatalogueEntry} entry
 * @returns {WordingViolation[]}
 */
export function checkStringRules(entry) {
  const key = `${entry.file}:${entry.path}`;
  const violations = checkJargon(entry, key);
  /** @param {WordingViolation['rule']} rule @param {string} detail */
  const add = (rule, detail) =>
    violations.push({
      rule,
      file: entry.file,
      line: entry.line,
      path: entry.path,
      value: entry.value,
      detail,
    });

  if (entry.value.includes('!'))
    add('no-exclamation', 'Exclamation marks are not allowed in product copy (docs/DESIGN.md §7)');
  if (EMOJI_PATTERN.test(entry.value))
    add('no-emoji', 'Emoji are not allowed in interface copy (docs/DESIGN.md §7)');
  if (
    entry.isToast &&
    !entry.dynamic &&
    entry.value.length > MAX_TOAST_LENGTH &&
    !LEGACY_TOAST_ALLOWLIST.has(key)
  ) {
    add(
      'toast-length',
      `Toast is ${entry.value.length} characters (max ${MAX_TOAST_LENGTH} for 320px phones)`,
    );
  }
  const ticketMatch = TICKET_ID_PATTERN.exec(entry.value);
  if (ticketMatch)
    add('no-ticket-id', `Internal reference "${ticketMatch[0]}" must not appear in UI copy`);
  const shoutingMatch = SHOUTING_PATTERN.exec(entry.value);
  if (shoutingMatch)
    add('no-shouting', `ALL-CAPS word "${shoutingMatch[0]}" breaks calm sentence-case tone`);
  if (!entry.dynamic && BARE_ACTION_PATTERN.test(entry.value.trim()))
    add(
      'no-bare-action',
      `Bare "${entry.value.trim()}" violates "say what will happen" (docs/DESIGN.md §7)`,
    );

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
