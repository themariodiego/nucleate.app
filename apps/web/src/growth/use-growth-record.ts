import { visibleRecordSections, type OwnRecord, type RecordEntry } from '@nucleate/shared/record';
import { useLayoutEffect, useRef, useState } from 'react';
import { memberChanged, requiresAccessCheck, responseStatus, wasAnswered } from '../api';
import { growthWords as words } from '../text';
import { giveKeyboardTo } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { useMemberRows } from '../use-member-rows';
import { recordApi } from './record-api';

type RecordTransform = (record: OwnRecord) => OwnRecord;
type FocusTarget = { kind: 'hide' | 'edit' | 'show'; key: string } | { kind: 'hidden-toggle' };

interface PendingChange {
  id: number;
  key: string;
  apply: RecordTransform;
  current: () => boolean;
}

const patchEntry =
  (key: string, change: (entry: RecordEntry) => RecordEntry): RecordTransform =>
  (record) => ({
    ...record,
    entries: record.entries.map((entry) => (entry.key === key ? change(entry) : entry)),
  });

const patchLead =
  (leadId: string, shared: boolean): RecordTransform =>
  (record) => ({
    ...record,
    leads: record.leads.map((lead) => (lead.id === leadId ? { ...lead, shared } : lead)),
  });

function findRecordButton(container: HTMLElement | null, target: FocusTarget): HTMLElement | null {
  if (!container || target.kind === 'hidden-toggle') return null;
  const attr =
    target.kind === 'hide' ? 'recordHide' : target.kind === 'edit' ? 'recordEdit' : 'recordShow';
  const selector =
    target.kind === 'hide'
      ? '[data-record-hide]'
      : target.kind === 'edit'
        ? '[data-record-edit]'
        : '[data-record-show]';
  return (
    [...container.querySelectorAll<HTMLElement>(selector)].find(
      (element) => element.dataset[attr] === target.key,
    ) ?? null
  );
}

/**
 * Loads the signed-in member's private Growth record with optimistic updates, rollback and toast
 * feedback on failure, object-scoped 403/404 handling via `ticket.report`, and predictable
 * keyboard focus handoff when a row is hidden or restored.
 */
export function useGrowthRecord(chapterSlug: string, memberId: string) {
  const showToast = useToast();
  const loaded = useMemberRows(chapterSlug, memberId, recordApi.read);

  const [underWay, setUnderWay] = useState<PendingChange[]>([]);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const changeId = useRef(0);
  const sent = useRef(0);
  const kept = useRef(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const hiddenToggleRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<FocusTarget | null>(null);

  const activeChanges = underWay.filter((item) => item.current());
  const base = loaded.state === 'ready' ? loaded.data : undefined;
  const record = base && activeChanges.reduce((now, { apply }) => apply(now), base);
  const pendingKeys = new Set(activeChanges.map((item) => item.key));

  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (!target || !record) return;
    pendingFocus.current = null;
    const element =
      target.kind === 'hidden-toggle'
        ? hiddenToggleRef.current
        : findRecordButton(cardRef.current, target);
    if (element) element.focus();
    else giveKeyboardTo(cardRef.current?.querySelector('h1') ?? null);
  }, [record]);

  const mutate = (
    scopeKey: string,
    apply: RecordTransform,
    send: () => Promise<OwnRecord>,
    done: string,
    undo?: () => void,
  ) => {
    const ticket = loaded.guard.ticket();
    if (!ticket) return;
    const order = ++sent.current;
    const id = ++changeId.current;
    const clear = () => {
      setUnderWay((now) => now.filter((item) => item.id !== id));
    };
    setUnderWay((now) => [...now, { id, key: scopeKey, apply, current: ticket.current }]);
    void send().then(
      (data) => {
        clear();
        if (order > kept.current) {
          kept.current = order;
          if (ticket.update({ memberId: data.memberId, data })) {
            showToast(undo ? { message: done, onUndo: undo } : { message: done });
          }
        } else if (ticket.current()) {
          showToast(undo ? { message: done, onUndo: undo } : { message: done });
        }
      },
      (error: unknown) => {
        clear();
        if (!ticket.current()) return;
        if (memberChanged(error) || responseStatus(error) === 401) {
          loaded.guard.deny(error);
          return;
        }
        // Object-scoped 403/404 write refusals (e.g. a demoted lead or stale entry key) check
        // membership via `ticket.report` instead of locking the member out of the chapter shell.
        if (requiresAccessCheck(error)) {
          ticket.report(error);
          showToast({ message: words.notSaved });
          loaded.refresh();
          return;
        }
        const answered = wasAnswered(error);
        showToast({ message: answered ? words.notSaved : words.noAnswer });
        if (!answered) loaded.refresh();
      },
    );
  };

  const saveEntry = (key: string, customText: string) => {
    mutate(
      key,
      patchEntry(key, (entry) => ({ ...entry, custom: customText, text: customText })),
      () => recordApi.editEntry(chapterSlug, memberId, { key, text: customText }),
      words.lineUpdated,
    );
  };

  const resetEntry = (key: string) => {
    mutate(
      key,
      patchEntry(key, (entry) => ({ ...entry, custom: null, text: entry.original })),
      () => recordApi.editEntry(chapterSlug, memberId, { key, text: null }),
      words.lineReset,
    );
  };

  const showEntry = (key: string) => {
    if (
      record &&
      document.activeElement instanceof HTMLElement &&
      cardRef.current?.contains(document.activeElement)
    ) {
      const hiddenKeys = record.entries.filter((entry) => entry.hidden).map((entry) => entry.key);
      const index = hiddenKeys.indexOf(key);
      const neighbour = hiddenKeys[index + 1] ?? hiddenKeys[index - 1];
      pendingFocus.current = neighbour ? { kind: 'show', key: neighbour } : { kind: 'edit', key };
    }
    mutate(
      key,
      patchEntry(key, (entry) => ({ ...entry, hidden: false })),
      () => recordApi.editEntry(chapterSlug, memberId, { key, hidden: false }),
      words.lineShown,
    );
  };

  const hideEntry = (key: string) => {
    if (
      record &&
      document.activeElement instanceof HTMLElement &&
      cardRef.current?.contains(document.activeElement)
    ) {
      const visibleKeys = visibleRecordSections(record.entries).flatMap((section) =>
        section.items.map((item) => item.key),
      );
      const index = visibleKeys.indexOf(key);
      const neighbour = visibleKeys[index + 1] ?? visibleKeys[index - 1];
      pendingFocus.current = neighbour
        ? { kind: 'hide', key: neighbour }
        : { kind: 'hidden-toggle' };
    }
    mutate(
      key,
      patchEntry(key, (entry) => ({ ...entry, hidden: true })),
      () => recordApi.editEntry(chapterSlug, memberId, { key, hidden: true }),
      words.lineHidden,
      () => {
        showEntry(key);
      },
    );
  };

  const toggleShare = (leadId: string, shared: boolean) => {
    mutate(
      `share:${leadId}`,
      patchLead(leadId, shared),
      () => recordApi.setShare(chapterSlug, memberId, leadId, shared),
      shared ? words.recordShared : words.sharingStopped,
    );
  };

  const downloadPdf = async () => {
    const ticket = loaded.guard.ticket();
    if (!ticket) return;
    setDownloadingPdf(true);
    try {
      const { blob, filename } = await recordApi.pdf(chapterSlug, memberId);
      if (!ticket.current()) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
      showToast({ message: words.pdfDownloaded });
    } catch (error) {
      if (!ticket.current()) return;
      if (memberChanged(error) || responseStatus(error) === 401) {
        loaded.guard.deny(error);
        return;
      }
      if (requiresAccessCheck(error)) {
        ticket.report(error);
        showToast({ message: words.pdfFailed });
        loaded.refresh();
        return;
      }
      const refused = await recordApi.refused(error);
      showToast({ message: refused === 'empty' ? words.pdfEmpty : words.pdfFailed });
    } finally {
      setDownloadingPdf(false);
    }
  };

  return {
    loaded,
    record,
    pendingKeys,
    downloadingPdf,
    cardRef,
    hiddenToggleRef,
    saveEntry,
    resetEntry,
    hideEntry,
    showEntry,
    toggleShare,
    downloadPdf,
  };
}
