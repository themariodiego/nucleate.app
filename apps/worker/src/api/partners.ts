import {
  addPartnerContactLogSchema,
  addPartnerContactSchema,
  importPartnersSchema,
  newPartnerSchema,
  partnerChangeSchema,
  partnerLimits,
  type ImportPartnersResult,
  type PartnerDetail,
  type PartnerRefusal,
  type PartnersList,
} from '@nucleate/shared/partners';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

type Answer =
  | PartnersList
  | PartnerDetail
  | ImportPartnersResult
  | { refused: PartnerRefusal }
  | 'member-changed'
  | undefined;

/**
 * Partners pipeline (story 10.4; R24, NF2), mounted at `/api/c/:chapter/partners`, behind session
 * and chapter membership checks and bound to the member the tab opened as (`X-Expected-Member`,
 * 412 otherwise). Accessible only to chapter leads and active members of the Partnerships team;
 * every other chapter member receives 404 so partner existence and business contacts stay hidden.
 */
export const partners = new Hono<InChapter>()
  .get('/', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.partnersFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .post('/', async (c) => {
    const asked = await bodyOf(c, newPartnerSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.createPartner(c.var.userId, asked, c.req.header('X-Expected-Member')),
    );
  })
  .post(
    '/import',
    bodyLimit({ maxSize: partnerLimits.importBytes, onError: (c) => c.body(null, 413) }),
    async (c) => {
      const asked = await bodyOf(c, importPartnersSchema);
      if (!asked) return c.body(null, 400);
      const store = chapterStore(c.env, c.var.chapter);
      return told(
        c,
        await store.importPartners(c.var.userId, asked, c.req.header('X-Expected-Member')),
      );
    },
  )
  .get('/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.partnerFor(c.var.userId, id, c.req.header('X-Expected-Member')));
  })
  .patch('/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const change = await bodyOf(c, partnerChangeSchema);
    if (!change) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.updatePartner(c.var.userId, id, change, c.req.header('X-Expected-Member')),
    );
  })
  .post('/:id/contacts', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const asked = await bodyOf(c, addPartnerContactSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.addPartnerContact(c.var.userId, id, asked, c.req.header('X-Expected-Member')),
    );
  })
  .delete('/:id/contacts/:contactId', async (c) => {
    const id = idIn(c);
    const contactId = idIn(c, 'contactId');
    if (!id || !contactId) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.deletePartnerContact(
        c.var.userId,
        id,
        contactId,
        c.req.header('X-Expected-Member'),
      ),
    );
  })
  .post('/:id/contact-logs', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const asked = await bodyOf(c, addPartnerContactLogSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.addPartnerContactLog(c.var.userId, id, asked, c.req.header('X-Expected-Member')),
    );
  });

function told(c: Context<InChapter>, answer: Answer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
