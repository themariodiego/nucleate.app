import { can, type NewTemplate, type Template, type TemplateRefused } from '@nucleate/shared';
import { eq, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import type { members } from './schema';
import { templates } from './schema';
import { unknownIn } from './tasks';

type Member = typeof members.$inferSelect;

/** What saving a template answers: the template as it is kept, why it was not, or nothing for a member who may not. */
export type TemplateAnswer = Template | TemplateRefused | undefined;

const told = { id: templates.id, title: templates.title, why: templates.why, done: templates.done };
const named = { size: templates.size, teamId: templates.teamId, playbookId: templates.playbookId };

/**
 * The chapter's templates (story 3.8), in the order they were saved: the three every chapter
 * starts with first, as they were written. For a member who may publish; `tasksFor` asks here for
 * them and tells nobody else.
 */
export function templatesFor(tx: Transaction): Template[] {
  return tx
    .select({ ...told, ...named })
    .from(templates)
    .orderBy(templates.createdAt, sql`${templates}.rowid`)
    .all();
}

/**
 * Keeps a task's words as a template, for a member who may publish (the one permissions function,
 * `publish-tasks`: whoever may put a task on the board may keep its words for the next), and
 * nothing for anybody else. A team or a playbook that is none of this chapter's is refused as a
 * task's is, and so is a second template of a title the chapter has one of already
 * (`templateExists`): the unique index would refuse it too, but a refusal named is one a page can
 * say in words.
 */
export function saveTemplate(
  tx: Transaction,
  actor: Member,
  asked: NewTemplate,
  now: Date,
): TemplateAnswer {
  if (!can(actor, 'publish-tasks')) return undefined;
  const refused = unknownIn(tx, asked);
  if (refused) return refused;
  const same = tx
    .select({ id: templates.id })
    .from(templates)
    .where(eq(templates.title, asked.title));
  if (same.get()) return { refused: 'templateExists' };
  const row = { id: crypto.randomUUID(), ...asked, createdBy: actor.id, createdAt: now };
  tx.insert(templates).values(row).run();
  const { title, why, done, size, teamId, playbookId } = row;
  return { id: row.id, title, why, done, size, teamId, playbookId };
}

/**
 * Deletes a template, for a member who may publish, and nothing for anybody else. The tasks made
 * from it stand as they are: a template is only ever read into a form. One that is not there is
 * `noTemplate`, deleted a moment ago or never this chapter's.
 */
export function deleteTemplate(
  tx: Transaction,
  actor: Member,
  id: string,
): true | { refused: 'noTemplate' } | undefined {
  if (!can(actor, 'publish-tasks')) return undefined;
  const gone = tx.delete(templates).where(eq(templates.id, id)).returning().get();
  return gone ? true : { refused: 'noTemplate' };
}
