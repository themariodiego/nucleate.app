import { crewSchema, type CrewChange } from '@nucleate/shared/crew';
import { ask, conflictOf } from '../api';
export async function fetchCrew(chapter: string, id: string, change?: CrewChange) {
  const path = `/api/c/${encodeURIComponent(chapter)}/events/${encodeURIComponent(id)}/crew`;
  return crewSchema.parse(await (await ask(path, change ? 'PUT' : 'GET', change)).json());
}
export async function crewConflict(error: unknown) {
  const reply = conflictOf(error);
  if (!reply) return;
  const data: unknown = await reply.json().catch(() => undefined);
  return data &&
    typeof data === 'object' &&
    'refused' in data &&
    (data.refused === 'taken' || data.refused === 'maximum')
    ? data.refused
    : 'changed';
}
