import {
  recordEntryChangeSchema,
  recordFilename,
  recordShareChangeSchema,
  visibleRecordSections,
  type OwnRecord,
  type RecordKind,
  type SharedRecord,
} from '@nucleate/shared/record';
import { buildRecordPdf } from '@nucleate/shared/record-pdf';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

type RecordAnswer = OwnRecord | SharedRecord | 'member-changed' | undefined;

const pdfSectionNames: Record<RecordKind, string> = {
  task: 'Tasks finished',
  event: 'Events crewed',
  role: 'Roles held',
  playbook: 'Playbooks written',
};

/**
 * Growth contribution record routes (story 9.1), under `/api/c/:chapter`, behind the session and
 * membership check and bound to the member the tab opened as (`X-Expected-Member`, 412 otherwise).
 * `/record`, `/record/entry`, `/record/shares/:id` and `/record/pdf` only ever read or write the
 * signed-in member's own record. `/record/members/:id` reads another member's visible record only
 * when `can(..., 'view-record')` allows it, answering 404 otherwise so nothing is disclosed.
 */
export const record = new Hono<InChapter>()
  .get('/record', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.recordFor(c.var.userId, c.var.chapter.name, c.req.header('X-Expected-Member')),
    );
  })
  .put('/record/entry', async (c) => {
    const asked = await bodyOf(c, recordEntryChangeSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.updateRecordEntry(
        c.var.userId,
        c.var.chapter.name,
        asked,
        c.req.header('X-Expected-Member'),
      ),
    );
  })
  .put('/record/shares/:id', async (c) => {
    const leadId = idIn(c);
    if (!leadId) return c.notFound();
    const asked = await bodyOf(c, recordShareChangeSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.setRecordShare(
        c.var.userId,
        c.var.chapter.name,
        leadId,
        asked.shared,
        c.req.header('X-Expected-Member'),
      ),
    );
  })
  .get('/record/pdf', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.recordFor(
      c.var.userId,
      c.var.chapter.name,
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    if (!answer) return c.notFound();
    if (visibleRecordSections(answer.entries).length === 0) {
      return c.json({ refused: 'empty' }, 409);
    }
    const bytes = buildRecordPdf(answer, pdfSectionNames, clock.now());
    const filename = recordFilename(answer.memberName, answer.chapterName, 'pdf');
    return c.body(bytes.buffer as ArrayBuffer, 200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
  })
  .get('/record/members/:id', async (c) => {
    const targetId = idIn(c);
    if (!targetId) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.sharedRecordFor(
        c.var.userId,
        targetId,
        c.var.chapter.name,
        c.req.header('X-Expected-Member'),
      ),
    );
  });

function told(c: Context<InChapter>, answer: RecordAnswer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (!answer) return c.notFound();
  return c.json(answer, 200);
}
