import { eq } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { exportMemberGrowth } from './member-export-growth';
import { exportMemberPersonal } from './member-export-personal';
import { exportMemberWork } from './member-export-work';
import {
  buildMemberNameMap,
  iso,
  maybeIso,
  type ChapterMeta,
  type MemberChapterExport,
  type MemberRow,
} from './privacy-data-helpers';
import { photos, teams } from './schema';

/**
 * Collects everything the chapter store holds about one member (story 12.4, AC1).
 * Strictly scoped to `member.id` — never reads another member's private data, partner contacts, or Slack webhooks.
 */
export function exportMemberChapterData(
  tx: Transaction,
  member: MemberRow,
  chapter: ChapterMeta,
  now: Date,
): MemberChapterExport {
  const id = member.id;
  const { nameOf } = buildMemberNameMap(tx);
  const teamRows = tx.select().from(teams).all();
  const teamNames = new Map(teamRows.map((row) => [row.id, row.name]));
  const coordinatedTeams = new Set(
    teamRows.filter((row) => row.coordinatorId === id).map((row) => row.id),
  );
  const photoRow = tx
    .select({ id: photos.id, createdAt: photos.createdAt })
    .from(photos)
    .where(eq(photos.memberId, id))
    .get();

  return {
    version: 1,
    exportedAt: iso(now),
    chapter,
    profile: {
      id: member.id,
      name: member.name,
      role: member.role,
      status: member.status,
      email: member.email,
      line: member.line,
      work: member.work,
      skills: member.skills,
      wants: member.wants,
      timeZone: member.timeZone,
      showEmail: member.showEmail,
      showWorking: member.showWorking,
      photo: photoRow ? { id: photoRow.id, createdAt: iso(photoRow.createdAt) } : null,
      createdAt: iso(member.createdAt),
      updatedAt: maybeIso(member.updatedAt),
    },
    ...exportMemberWork(tx, id, teamNames, coordinatedTeams),
    ...exportMemberPersonal(tx, id, nameOf),
    ...exportMemberGrowth(tx, id, nameOf),
  };
}
