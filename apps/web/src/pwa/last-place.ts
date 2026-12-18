/**
 * Remembers the signed-in member's last visited chapter route so an installed app reopened from
 * its icon (`/?source=pwa` or standalone display mode) picks up where they left off (story 12.1).
 */

import { clearSavedDrafts } from './boot';
import { clearOfflineData } from './offline-shell';

export const LAST_PLACE_KEY = 'nucleate:last-place';
export const WHATS_NEW_DISMISSED_PREFIX = 'nucleate:whats-new-dismissed:';

export const whatsNewDismissedKey = (chapter: string, memberId: string) =>
  `${WHATS_NEW_DISMISSED_PREFIX}${chapter}:${memberId}`;

function readStorage(kind: 'localStorage' | 'sessionStorage'): Storage | undefined {
  try {
    return globalThis[kind];
  } catch {
    return undefined;
  }
}

/** Reads the release version this member last dismissed on Home in this chapter, if any. */
export function readDismissedRelease(chapter: string, memberId: string): string | null {
  if (!chapter || !memberId) return null;
  try {
    return readStorage('localStorage')?.getItem(whatsNewDismissedKey(chapter, memberId)) ?? null;
  } catch {
    return null;
  }
}

/** Remembers that this member dismissed a release version's What's new line on Home. */
export function dismissRelease(chapter: string, memberId: string, version: string): void {
  if (!chapter || !memberId || !version) return;
  try {
    readStorage('localStorage')?.setItem(whatsNewDismissedKey(chapter, memberId), version);
  } catch {
    // Storage may be refused.
  }
}

const slugRe = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const blockedRe =
  /^(?:api|assets|authorize|components|demo|icons|invitation|mcp|oauth|settings|sign-in|unsubscribe)$/;
const unsafeRe = /[?#\\:]/;

export interface SafeChapterPath {
  chapter: string;
  path: string;
}

/** Validates that `raw` is a safe same-origin chapter path (`/<slug>/<place>...`). */
export function safeChapterPath(raw: string): SafeChapterPath | null {
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.length > 256 || unsafeRe.test(raw)) {
    return null;
  }
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  const segments = (raw.length > 1 && raw.endsWith('/') ? raw.slice(0, -1) : raw)
    .slice(1)
    .split('/');
  const [chapter, section] = segments;
  if (
    segments.length < 2 ||
    !chapter ||
    !section ||
    !slugRe.test(chapter) ||
    blockedRe.test(chapter) ||
    segments.some((s) => !s || s === '.' || s === '..') ||
    (section === 'notifications' && segments.length > 2)
  ) {
    return null;
  }
  return { chapter, path: `/${segments.join('/')}` };
}

/** Whether opening `/` should resume the member's last visited chapter page. */
export function shouldResumeLastPlace(search: string, standalone: boolean): boolean {
  return standalone || new URLSearchParams(search).get('source') === 'pwa';
}

function isRecoverySessionDraftKey(key: string): boolean {
  return key.startsWith('proposal:') || key.startsWith('["planning",');
}

/** Saves the member's current chapter pathname when it belongs to their verified chapter. */
export function rememberLastPlace(chapter: string, memberId: string, pathname: string): void {
  const safe = memberId ? safeChapterPath(pathname) : null;
  if (safe?.chapter !== chapter) return;
  try {
    readStorage('localStorage')?.setItem(
      LAST_PLACE_KEY,
      JSON.stringify({ chapter, memberId, path: safe.path }),
    );
  } catch {
    // Storage may be refused.
  }
}

const LOCAL_DRAFT_PREFIXES = [
  WHATS_NEW_DISMISSED_PREFIX,
  'feedback:',
  'comment:',
  'feed-comment:',
  'guide:',
  'guide-suggestion:',
  'opportunity:',
  'xp-correction:',
  'correction:',
  'onboarding:',
  'perk:',
  'season:',
  'board-filter:',
] as const;

const SESSION_DRAFT_PREFIXES = [
  'proposal:',
  'focus-record:',
  '["planning",',
  'notification-read:',
] as const;

/** Matches event-crew draft keys (`JSON.stringify([chapter, memberId, eventId]) + ':role' | ':wrap' | ':budget:...'`). */
const CREW_DRAFT_KEY_RE = /^\["[^"]+","[^"]+","[^"]+"\]:(?:role|wrap|budget:)/;
const PROPOSAL_RETURN_KEY = 'return-to-event-proposals';

/** Whether this tab has an active passive-expiry proposal or planning sign-in recovery in progress. */
export function hasPendingProposalReturn(): boolean {
  try {
    return Boolean(readStorage('sessionStorage')?.getItem(PROPOSAL_RETURN_KEY));
  } catch {
    return false;
  }
}

/** Clears any leftover `return-to-event-proposals` marker and proposal/planning drafts from `sessionStorage`. */
export function clearPendingProposalDrafts(): void {
  const session = readStorage('sessionStorage');
  if (!session) return;
  try {
    session.removeItem(PROPOSAL_RETURN_KEY);
  } catch {
    // Storage may be refused.
  }
  wipeMatchingKeys(session, isRecoverySessionDraftKey);
}

function wipeMatchingKeys(storage: Storage | undefined, shouldRemove: (key: string) => boolean) {
  if (!storage) return;
  try {
    if (typeof storage.length !== 'number' || typeof storage.key !== 'function') return;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && shouldRemove(key)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Storage may be refused.
  }
}

/**
 * Clears stored last place, pending update drafts, offline data, and (by default) all member-keyed
 * markers and unsent drafts across `localStorage` (including dismissed What's new markers) and
 * `sessionStorage` (on sign-out, account deletion, switch, or invalidation).
 * - Pass `{ keepSessionProposal: true }` only while a tab's passive session-expiry recovery UI or
 *   a withheld chapter refusal (`403`/`404`) is retaining the owner's unsent proposal, review, or
 *   event draft for reload recovery (still wiping `localStorage` drafts and dismissed What's new
 *   markers, `last-place`, `offline:*`, and `update-drafts`).
 * - Pass `{ keepMemberDrafts: true }` only when a mounted tab is passively withheld (`401`/`412`/
 *   transient `503`) so shell resume/offline state is cleared immediately without letting a stale
 *   tab wipe another member's or same-member's member-keyed drafts or markers before explicit
 *   sign-out/switch.
 */
export function clearLastPlace(options?: {
  keepSessionProposal?: boolean;
  keepMemberDrafts?: boolean;
}): void {
  clearSavedDrafts();
  const local = readStorage('localStorage');
  try {
    local?.removeItem(LAST_PLACE_KEY);
  } catch {
    // Storage may be refused.
  }
  if (!options?.keepMemberDrafts) {
    wipeMatchingKeys(
      local,
      (key) =>
        LOCAL_DRAFT_PREFIXES.some((prefix) => key.startsWith(prefix)) ||
        CREW_DRAFT_KEY_RE.test(key),
    );
    const session = readStorage('sessionStorage');
    const keepProposal = Boolean(options?.keepSessionProposal);
    if (!keepProposal) {
      try {
        session?.removeItem(PROPOSAL_RETURN_KEY);
      } catch {
        // Storage may be refused.
      }
    }
    wipeMatchingKeys(session, (key) => {
      if (keepProposal && isRecoverySessionDraftKey(key)) return false;
      return (
        SESSION_DRAFT_PREFIXES.some((prefix) => key.startsWith(prefix)) ||
        CREW_DRAFT_KEY_RE.test(key)
      );
    });
  }
  clearOfflineData();
}

export interface LastPlace {
  chapter: string;
  memberId: string;
  path: string;
}

/** Reads the stored last place only if it is valid and still in `allowedChapters`. */
export function readLastPlaceFor(allowedChapters: readonly string[]): LastPlace | null {
  if (allowedChapters.length === 0) {
    clearLastPlace();
    return null;
  }
  let raw: string | null;
  try {
    raw = readStorage('localStorage')?.getItem(LAST_PLACE_KEY) ?? null;
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw) as { chapter?: unknown; memberId?: unknown; path?: unknown };
    if (
      typeof entry.chapter === 'string' &&
      typeof entry.memberId === 'string' &&
      entry.memberId &&
      typeof entry.path === 'string' &&
      allowedChapters.includes(entry.chapter)
    ) {
      const safe = safeChapterPath(entry.path);
      if (safe?.chapter === entry.chapter) {
        return { chapter: entry.chapter, memberId: entry.memberId, path: safe.path };
      }
    }
  } catch {
    // Corrupt JSON cleared below.
  }
  clearLastPlace();
  return null;
}

/**
 * Verifies a stored last place against the server's active member for that chapter before resuming.
 * Clears stored state and returns `null` on `412`, refusal, or member mismatch.
 */
export async function verifyLastPlace(
  saved: LastPlace,
  checkMember: (chapter: string, expectedMemberId: string) => Promise<{ member: { id: string } }>,
  isCancelled: () => boolean = () => false,
): Promise<string | null> {
  try {
    const confirmed = await checkMember(saved.chapter, saved.memberId);
    if (isCancelled()) return null;
    if (confirmed.member.id === saved.memberId) return saved.path;
  } catch {
    if (isCancelled()) return null;
  }
  clearLastPlace();
  return null;
}
