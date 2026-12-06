import { eventDetailSchema, eventsSchema, timeZoneOrDevice } from '@nucleate/shared';
import { ask } from '../api';

const eventAt = (chapter: string, id: string) =>
  `/api/c/${chapter}/events/${encodeURIComponent(id)}`;

export const scheduledEvents = {
  events: async (chapter: string, member: string) => {
    const data = eventsSchema.parse(
      await (
        await ask(`/api/c/${chapter}/events`, 'GET', undefined, { 'X-Expected-Member': member })
      ).json(),
    );
    return { memberId: data.viewerId, data };
  },
  event: async (chapter: string, id: string, member: string) =>
    eventDetailSchema.parse(
      await (
        await ask(eventAt(chapter, id), 'GET', undefined, { 'X-Expected-Member': member })
      ).json(),
    ),
  signup: async (chapter: string, id: string, expectedMember: string, joined: boolean) =>
    eventDetailSchema.parse(
      await (
        await ask(eventAt(chapter, id) + '/signup', 'PUT', {
          expectedMember,
          joined,
          ...(joined && { deviceZone: timeZoneOrDevice(null) }),
        })
      ).json(),
    ),
  calendar: async (chapter: string, id: string, member: string) =>
    (
      await ask(eventAt(chapter, id) + '/calendar', 'GET', undefined, {
        'X-Expected-Member': member,
      })
    ).blob(),
};
