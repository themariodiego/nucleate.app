import { crewSchema, type CrewChange } from '@nucleate/shared/crew';
import { ask, conflictOf } from '../api';
export async function fetchCrew(chapter: string, id: string, request: string | CrewChange) {
  const path = `/api/c/${encodeURIComponent(chapter)}/events/${encodeURIComponent(id)}/crew`;
  const reply =
    typeof request === 'string'
      ? await ask(path, 'GET', undefined, { 'X-Expected-Member': request })
      : await ask(path, 'PUT', request);
  return crewSchema.parse(await reply.json());
}
export async function crewConflict(error: unknown) {
  const reply = conflictOf(error);
  if (!reply) return;
  const data: unknown = await reply.json().catch(() => undefined);
  return data &&
    typeof data === 'object' &&
    'refused' in data &&
    (data.refused === 'taken' ||
      data.refused === 'maximum' ||
      data.refused === 'closed' ||
      data.refused === 'published')
    ? data.refused
    : 'changed';
}
