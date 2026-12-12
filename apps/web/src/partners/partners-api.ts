import {
  importPartnersResultSchema,
  partnerDetailSchema,
  partnerRefusedSchema,
  partnersListSchema,
  type AddPartnerContact,
  type AddPartnerContactLog,
  type ImportPartners,
  type NewPartner,
  type PartnerChange,
  type PartnerRefusal,
} from '@nucleate/shared/partners';
import { ask, conflictOf } from '../api';

const base = (chapter: string) => `/api/c/${chapter}/partners`;
const expected = (memberId: string) => ({ 'X-Expected-Member': memberId });

/** Authenticated API calls for the chapter partners pipeline (story 10.4). */
export const partnersApi = {
  async list(chapter: string, expectedMember: string) {
    const answer = await ask(base(chapter), 'GET', undefined, expected(expectedMember));
    const data = partnersListSchema.parse(await answer.json());
    return { memberId: data.memberId, data };
  },

  async detail(chapter: string, expectedMember: string, id: string) {
    const answer = await ask(`${base(chapter)}/${id}`, 'GET', undefined, expected(expectedMember));
    const data = partnerDetailSchema.parse(await answer.json());
    return { memberId: data.memberId, data };
  },

  async create(chapter: string, expectedMember: string, body: NewPartner) {
    const answer = await ask(base(chapter), 'POST', body, expected(expectedMember));
    return partnerDetailSchema.parse(await answer.json());
  },

  async update(chapter: string, expectedMember: string, id: string, body: PartnerChange) {
    const answer = await ask(`${base(chapter)}/${id}`, 'PATCH', body, expected(expectedMember));
    return partnerDetailSchema.parse(await answer.json());
  },

  async addContact(chapter: string, expectedMember: string, id: string, body: AddPartnerContact) {
    const answer = await ask(
      `${base(chapter)}/${id}/contacts`,
      'POST',
      body,
      expected(expectedMember),
    );
    return partnerDetailSchema.parse(await answer.json());
  },

  async deleteContact(chapter: string, expectedMember: string, id: string, contactId: string) {
    const answer = await ask(
      `${base(chapter)}/${id}/contacts/${contactId}`,
      'DELETE',
      undefined,
      expected(expectedMember),
    );
    return partnerDetailSchema.parse(await answer.json());
  },

  async addContactLog(
    chapter: string,
    expectedMember: string,
    id: string,
    body: AddPartnerContactLog,
  ) {
    const answer = await ask(
      `${base(chapter)}/${id}/contact-logs`,
      'POST',
      body,
      expected(expectedMember),
    );
    return partnerDetailSchema.parse(await answer.json());
  },

  async importSpreadsheet(chapter: string, expectedMember: string, body: ImportPartners) {
    const answer = await ask(`${base(chapter)}/import`, 'POST', body, expected(expectedMember));
    return importPartnersResultSchema.parse(await answer.json());
  },

  async refused(error: unknown): Promise<PartnerRefusal | undefined> {
    const said = conflictOf(error);
    if (!said) return undefined;
    const parsed = partnerRefusedSchema.safeParse(await said.json().catch(() => undefined));
    return parsed.success ? parsed.data.refused : undefined;
  },
};
