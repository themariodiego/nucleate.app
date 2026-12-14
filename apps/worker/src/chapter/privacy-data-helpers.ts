import { formerMemberName, type MemberDataExport } from '@nucleate/shared/privacy-data';
import type { Transaction } from './chapter-store';
import { members } from './schema';

export type MemberRow = typeof members.$inferSelect;

export interface ChapterMeta {
  id: string;
  slug: string;
  name: string;
}

/** Chapter-side payload for a member's own personal data export (combined with directory & connector info in the API route). */
export type MemberChapterExport = Omit<MemberDataExport, 'account' | 'connector'>;

export const iso = (date: Date) => date.toISOString();
export const maybeIso = (date: Date | null) => (date ? date.toISOString() : null);

/** Builds an id -> display-name lookup across the chapter, mapping blank/missing names to Former member. */
export function buildMemberNameMap(tx: Transaction) {
  const memberNames = new Map(
    tx
      .select({ id: members.id, name: members.name })
      .from(members)
      .all()
      .map((row) => [row.id, row.name || formerMemberName]),
  );
  const nameOf = (memberId: string | null) =>
    memberId ? (memberNames.get(memberId) ?? formerMemberName) : null;
  return { memberNames, nameOf };
}
