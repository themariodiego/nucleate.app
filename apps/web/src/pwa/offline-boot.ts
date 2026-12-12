import type { Me, Session } from '@nucleate/shared';
import { clearOfflineData, OFFLINE_PREFIX } from './offline-shell';

const OWNER_KEY = `${OFFLINE_PREFIX}owner`;
const SESSION_KEY = `${OFFLINE_PREFIX}session`;
const ME_KEY = `${OFFLINE_PREFIX}me`;

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be full or unavailable.
  }
}

/** Saves minimal chapter list for offline boot from `/`. */
export function saveOfflineSession(chapters: Session['chapters']): void {
  writeJson(
    SESSION_KEY,
    chapters.map(({ slug, name }) => ({ slug, name })),
  );
}

/** Reads the cached chapter list when booting `/` offline. */
export function readOfflineSession(): Session | null {
  const list = readJson(SESSION_KEY) as Session['chapters'] | null;
  return Array.isArray(list) && list.length > 0 ? { chapters: list } : null;
}

interface StoredShellMe {
  chapter: Me['chapter'];
  member: Pick<Me['member'], 'id' | 'name' | 'role' | 'photo' | 'timeZone'>;
}

/**
 * Saves redacted shell identity (no email or personal bio fields) so the chapter shell can open
 * cached tasks and playbooks while offline. Wipes any prior member's offline data first.
 */
export function saveOfflineMe(chapter: string, { chapter: c, member: m }: Me): void {
  const next = `${chapter}:${m.id}`;
  try {
    const current = localStorage.getItem(OWNER_KEY);
    if (current && current !== next) clearOfflineData();
    localStorage.setItem(OWNER_KEY, next);
  } catch {
    return;
  }
  writeJson(ME_KEY, {
    chapter: c,
    member: { id: m.id, name: m.name, role: m.role, photo: m.photo, timeZone: m.timeZone },
  });
}

/** Reads cached shell identity only if it matches `chapter` and optional `expectedMemberId`. */
export function readOfflineMe(chapter: string, expectedMemberId?: string): Me | null {
  const stored = readJson(ME_KEY) as StoredShellMe | null;
  const memberId = stored?.member.id;
  let owner: string | null;
  try {
    owner = localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
  if (
    stored?.chapter.slug !== chapter ||
    !memberId ||
    owner !== `${chapter}:${memberId}` ||
    (expectedMemberId !== undefined && memberId !== expectedMemberId)
  ) {
    return null;
  }
  return {
    chapter: stored.chapter,
    member: {
      ...stored.member,
      email: '',
      line: '',
      work: '',
      skills: [],
      wants: [],
      showEmail: false,
      showWorking: false,
      onPartnershipsTeam: false,
    },
  };
}
