import { crewSchema, type CrewChange } from '@nucleate/shared/crew';
import { ask, conflictOf } from '../api';
export async function fetchCrew(chapter: string, id: string, request: string | CrewChange) {
  const path = `/api/c/${encodeURIComponent(chapter)}/events/${encodeURIComponent(id)}/crew`;
  const member = typeof request === 'string' ? request : request.expectedMember;
  // Measure from dispatch: even a delayed response cannot extend access to the roster.
  // A write is sent once. If its view has already expired, fetch the current one as that member.
  for (;;) {
    const sent = performance.now();
    const reply =
      typeof request === 'string'
        ? await ask(path, 'GET', undefined, { 'X-Expected-Member': member })
        : await ask(path, 'PUT', request);
    const data = crewSchema.parse(await reply.json());
    const verifyAt = data.nextBoundaryInMs === null ? null : sent + data.nextBoundaryInMs;
    if (verifyAt === null || verifyAt > performance.now()) return { ...data, verifyAt };
    request = member;
  }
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
