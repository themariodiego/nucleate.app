import {
  fileLinkRefusedSchema,
  fileLinksSchema,
  type FileLinkRefusal,
  type FileLinks,
  type FileLinkTargetKind,
  type NewFileLink,
  type UpdateFileLink,
} from '@nucleate/shared/file-links';
import { ask, conflictOf, memberChanged, responseStatus, wasAnswered } from '../api';
import { fileLinkWords as words } from '../text';
import { useToast } from '../ui/toast';
import type { useMemberRows } from '../use-member-rows';

const as = (member: string) => ({ 'X-Expected-Member': member });
const read = async (answer: Promise<Response>) =>
  fileLinksSchema.parse(await (await answer).json());

const segmentOf: Record<FileLinkTargetKind, string> = {
  task: 'tasks',
  playbook: 'playbooks',
  event: 'events',
};

const targetPath = (chapter: string, kind: FileLinkTargetKind, id: string) =>
  `/api/c/${chapter}/${segmentOf[kind]}/${encodeURIComponent(id)}/links`;

/** The routes of attached file links (story 11.6), each bound to the tab's verified member. */
export const fileLinksApi = {
  read: (chapter: string, member: string, kind: FileLinkTargetKind, id: string) =>
    read(ask(targetPath(chapter, kind, id), 'GET', undefined, as(member))),
  attach: (
    chapter: string,
    member: string,
    kind: FileLinkTargetKind,
    id: string,
    input: NewFileLink,
  ) => read(ask(targetPath(chapter, kind, id), 'POST', input, as(member))),
  rename: (chapter: string, member: string, linkId: string, input: UpdateFileLink) =>
    read(ask(`/api/c/${chapter}/links/${encodeURIComponent(linkId)}`, 'PATCH', input, as(member))),
  remove: (chapter: string, member: string, linkId: string) =>
    read(
      ask(`/api/c/${chapter}/links/${encodeURIComponent(linkId)}`, 'DELETE', undefined, as(member)),
    ),
  refused: async (error: unknown): Promise<FileLinkRefusal | undefined> => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return fileLinkRefusedSchema.safeParse(said).data?.refused;
  },
};

export type LoadedFileLinks = ReturnType<typeof useMemberRows<FileLinks>>;

interface MutationTrack {
  seq: number;
  inFlight: number;
  overlapped: boolean;
}

const tracks = new WeakMap<LoadedFileLinks['guard'], MutationTrack>();

function trackOf(guard: LoadedFileLinks['guard']): MutationTrack {
  let track = tracks.get(guard);
  if (!track) {
    track = { seq: 0, inFlight: 0, overlapped: false };
    tracks.set(guard, track);
  }
  return track;
}

export type FileLinkMutationResult = 'ok' | 'changed' | 'failed';

/**
 * Sends a file-link mutation with optimistic update and rollback on failure.
 * Keeps `guard.deny` strictly for 401/412; object-scoped 403/404 refusals call `ticket.report`
 * so a missing target or role change never drops the chapter shell, then refreshes cleanly.
 */
export function useFileLinkChange(loaded: LoadedFileLinks) {
  const showToast = useToast();
  return async ({
    send,
    done,
    optimistic,
  }: {
    send: () => Promise<FileLinks>;
    done: string;
    optimistic?: (current: FileLinks) => FileLinks;
  }): Promise<FileLinkMutationResult> => {
    const ticket = loaded.guard.ticket();
    if (!ticket) return 'failed';
    const track = trackOf(loaded.guard);
    if (track.inFlight > 0) track.overlapped = true;
    track.inFlight += 1;
    const order = ++track.seq;
    const before = loaded.state === 'ready' ? loaded.data : undefined;
    if (before && optimistic) {
      const preview = optimistic(before);
      ticket.update({ memberId: preview.memberId, data: preview });
    }
    try {
      const data = await send();
      track.inFlight = Math.max(0, track.inFlight - 1);
      if (!ticket.current()) return 'failed';
      const needRefresh = order !== track.seq || track.overlapped;
      if (track.inFlight === 0) track.overlapped = false;
      if (order === track.seq) {
        if (!ticket.update({ memberId: data.memberId, data })) return 'failed';
      }
      showToast({ message: done });
      if (needRefresh && track.inFlight === 0) loaded.refresh();
      return 'ok';
    } catch (error) {
      track.inFlight = Math.max(0, track.inFlight - 1);
      if (track.inFlight === 0) track.overlapped = false;
      if (!ticket.current()) return 'failed';
      if (memberChanged(error) || responseStatus(error) === 401) {
        loaded.guard.deny(error);
        return 'failed';
      }
      if (before && optimistic) {
        ticket.update({ memberId: before.memberId, data: before });
      }
      const status = responseStatus(error);
      if (status === 403 || status === 404) {
        ticket.report(error);
        showToast({ message: status === 403 ? words.notAllowed : words.notSaved });
        loaded.refresh();
        return 'failed';
      }
      const refused = await fileLinksApi.refused(error);
      if (refused === 'changed') {
        showToast({ message: words.changedToast });
        loaded.refresh();
        return 'changed';
      }
      const answered = wasAnswered(error);
      showToast({ message: answered ? words.notSaved : words.noAnswer });
      loaded.refresh();
      return 'failed';
    }
  };
}
