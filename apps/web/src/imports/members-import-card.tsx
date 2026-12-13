import {
  importLimits,
  parseMembersImportSpreadsheet,
  type MemberPreviewStatus,
  type ParsedMembersSpreadsheet,
} from '@nucleate/shared/imports';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { refusalOf, requiresAccessCheck } from '../api';
import { importWords, invitationWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { inSentence } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { useVerifiedTickets } from '../ui/verified-panel';
import { importsApi } from './imports-api';

const words = importWords.members;

interface Props {
  chapterSlug: string;
  memberId: string;
  onAccessDenied: (error: unknown) => void;
  onDirtyChange: (dirty: boolean) => void;
}

/**
 * Lead-only members invitation CSV/TSV import card (story 11.5; AC1).
 * Parses syntax locally, checks chapter-local readiness on the server without revealing other
 * chapters, marks every problem with plain text, and sends invitations only on confirm.
 */
export function MembersImportCard({ chapterSlug, memberId, onAccessDenied, onDirtyChange }: Props) {
  const headingId = useId();
  const fileId = useId();
  const showToast = useToast();
  const getTicket = useVerifiedTickets();
  const fileRef = useRef<HTMLInputElement>(null);
  const doneLinkRef = useRef<HTMLAnchorElement>(null);
  const readSeq = useRef(0);
  const previewingFor = useRef<ParsedMembersSpreadsheet | null>(null);
  const confirmingRef = useRef(false);

  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [parsed, setParsed] = useState<ParsedMembersSpreadsheet | null>(null);
  const [chapterStatuses, setChapterStatuses] = useState<Map<string, MemberPreviewStatus> | null>(
    null,
  );
  const [previewError, setPreviewError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [doneCount, setDoneCount] = useState<number | null>(null);

  const hasTicket = Boolean(getTicket());
  const checking = Boolean(
    parsed &&
    !parsed.fileError &&
    parsed.validCount > 0 &&
    chapterStatuses === null &&
    !previewError,
  );

  useEffect(() => {
    if (!parsed || parsed.fileError || parsed.validCount === 0) return;
    if (chapterStatuses !== null || previewError !== undefined) return;
    if (previewingFor.current === parsed) return;
    const ticket = getTicket();
    if (!ticket) return;

    const target = parsed;
    previewingFor.current = target;
    const candidates = target.rows
      .filter((row) => row.errors.length === 0)
      .map(({ email, role }) => ({ email, role }));

    void (async () => {
      try {
        const result = await importsApi.previewMembers(chapterSlug, memberId, {
          people: candidates,
        });
        if (previewingFor.current !== target) return;
        await ticket.resume(() => {
          if (previewingFor.current !== target) return;
          const map = new Map(result.statuses.map(({ email, status }) => [email, status]));
          setChapterStatuses(map);
          const readyCount = result.statuses.filter(({ status }) => status === 'ready').length;
          onDirtyChange(readyCount > 0);
        });
      } catch (error) {
        if (previewingFor.current !== target) return;
        await ticket.resume(() => {
          if (previewingFor.current !== target) return;
          if (requiresAccessCheck(error)) {
            onAccessDenied(error);
            return;
          }
          setPreviewError(words.previewFailed);
          onDirtyChange(false);
        });
      } finally {
        if (previewingFor.current === target) previewingFor.current = null;
      }
    })();
  }, [
    parsed,
    chapterStatuses,
    previewError,
    hasTicket,
    getTicket,
    chapterSlug,
    memberId,
    onAccessDenied,
    onDirtyChange,
  ]);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const seq = (readSeq.current += 1);
    previewingFor.current = null;
    setDoneCount(null);
    setPreviewError(undefined);
    setChapterStatuses(null);
    const finishEmpty = (next: ParsedMembersSpreadsheet | null) => {
      setParsed(next);
      onDirtyChange(false);
    };
    if (!file) {
      finishEmpty(null);
      return;
    }
    setRequestId(crypto.randomUUID());
    if (file.size > importLimits.bytes) {
      finishEmpty({ ok: false, fileError: 'tooLarge', rows: [], validCount: 0, errorCount: 0 });
      return;
    }
    const content = await file.text();
    if (readSeq.current !== seq) return;
    const next = parseMembersImportSpreadsheet(content, file.size);
    if (next.fileError || next.validCount === 0) {
      finishEmpty(next);
      return;
    }
    setParsed(next);
  };

  const rows = parsed && !parsed.fileError ? parsed.rows : [];
  const rowProblems = (row: (typeof rows)[number]): string[] => {
    const issues = row.errors.map(words.rowError);
    if (issues.length === 0 && chapterStatuses) {
      const status = chapterStatuses.get(row.email);
      if (status && status !== 'ready') issues.push(words.chapterStatus(status));
    }
    return issues;
  };

  const readyPeople =
    chapterStatuses && parsed && !parsed.fileError
      ? parsed.rows
          .filter((row) => row.errors.length === 0 && chapterStatuses.get(row.email) === 'ready')
          .map(({ email, role }) => ({ email, role }))
      : [];
  const problemCount = rows.filter((row) => rowProblems(row).length > 0).length;
  const canConfirm = !checking && !previewError && readyPeople.length > 0 && !confirming;

  const confirm = async () => {
    if (!canConfirm || confirmingRef.current) return;
    const ticket = getTicket();
    if (!ticket) return;
    restOfGestureGoesNowhere();
    confirmingRef.current = true;
    setConfirming(true);
    try {
      const result = await importsApi.confirmMembers(chapterSlug, memberId, {
        requestId,
        people: readyPeople,
      });
      await ticket.resume(() => {
        previewingFor.current = null;
        setDoneCount(result.invitedCount);
        setParsed(null);
        setChapterStatuses(null);
        setRequestId(crypto.randomUUID());
        if (fileRef.current) fileRef.current.value = '';
        onDirtyChange(false);
        showToast({ message: words.sentToast });
      });
    } catch (error) {
      const rateLimited = refusalOf(error) === 'too-many-requests';
      const refused =
        requiresAccessCheck(error) || rateLimited
          ? undefined
          : await importsApi.refusedMembers(error);
      await ticket.resume(() => {
        if (requiresAccessCheck(error)) {
          onAccessDenied(error);
          return;
        }
        if (rateLimited) {
          showToast({ message: invitationWords.tooManyRequests });
          return;
        }
        if (refused && chapterStatuses) {
          const updated = new Map(chapterStatuses);
          for (const item of refused) updated.set(item.email, item.reason);
          setChapterStatuses(updated);
          setRequestId(crypto.randomUUID());
          const remainingReady =
            parsed && !parsed.fileError
              ? parsed.rows.filter(
                  (row) => row.errors.length === 0 && updated.get(row.email) === 'ready',
                ).length
              : 0;
          onDirtyChange(remainingReady > 0);
          showToast({ message: words.conflictToast });
          return;
        }
        showToast({ message: words.notSentToast });
      });
    } finally {
      confirmingRef.current = false;
      setConfirming(false);
    }
  };

  return (
    <section aria-labelledby={headingId}>
      <Card className="grid grid-cols-1 gap-16">
        <div className="grid grid-cols-1 gap-8">
          <h2 id={headingId} className="text-title-sm">
            {words.heading}
          </h2>
          <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>

        {!__SIGN_IN_LINKS__ ? (
          <p className="w-fit max-w-form text-body-sm text-ink-soft">
            {invitationWords.notSwitchedOn}
          </p>
        ) : (
          <>
            <div className="grid max-w-form grid-cols-1 gap-8">
              <label htmlFor={fileId} className="text-body-sm">
                {words.fileLabel}
              </label>
              <input
                ref={fileRef}
                id={fileId}
                type="file"
                accept=".csv,.tsv,text/csv,text/tab-separated-values"
                onChange={(event) => void handleFile(event)}
                className="block w-full cursor-pointer rounded-field border border-line-strong bg-surface p-12 text-body-sm text-ink file:mr-12 file:rounded-control file:border-0 file:bg-line file:px-12 file:py-8 file:text-body-sm file:text-ink"
              />
              <p className="text-body-sm text-ink-soft">{words.fileHint}</p>
            </div>

            {parsed?.fileError && (
              <p role="alert" className="w-fit max-w-form text-body-sm text-red-ink">
                {words.fileErrors[parsed.fileError]}
              </p>
            )}

            {checking && (
              <p role="status" className="w-fit max-w-form text-body-sm text-ink-soft">
                {words.checking}
              </p>
            )}

            {previewError && (
              <p role="alert" className="w-fit max-w-form text-body-sm text-red-ink">
                {previewError}
              </p>
            )}

            {(doneCount !== null ||
              (parsed && !parsed.fileError && !checking && !previewError)) && (
              <KeyboardPlace elseTo={doneLinkRef}>
                {doneCount !== null && (
                  <div
                    role="status"
                    className="grid grid-cols-1 justify-items-start gap-8 rounded-field bg-canvas p-12"
                  >
                    <p className="w-fit max-w-form text-body-sm">{words.doneSummary(doneCount)}</p>
                    <Link
                      ref={doneLinkRef}
                      to="/$chapter/invitations"
                      params={{ chapter: chapterSlug }}
                      state={{ pressed: 'ifUnclaimed' }}
                      className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
                    >
                      {words.viewPending}
                    </Link>
                  </div>
                )}

                {parsed && !parsed.fileError && !checking && !previewError && (
                  <div className="grid grid-cols-1 gap-16">
                    <div className="grid grid-cols-1 gap-8 rounded-field bg-canvas p-12">
                      <p className="w-fit max-w-form text-body-sm">
                        {readyPeople.length > 0
                          ? words.summary(readyPeople.length)
                          : words.noneReady}
                      </p>
                      {problemCount > 0 && (
                        <p role="alert" className="w-fit max-w-form text-body-sm text-red-ink">
                          {words.skipped(problemCount)}
                        </p>
                      )}
                    </div>

                    <ul
                      aria-label={words.previewLabel}
                      className="grid grid-cols-1 divide-y divide-line rounded-field border border-line px-12"
                    >
                      {rows.map((row) => {
                        const problems = rowProblems(row);
                        const hasInvalidRole = row.errors.some(
                          (error) => error.code === 'invalidRole',
                        );
                        const hasEmailText = Boolean(row.email || row.rawEmail);
                        const statusLabel =
                          problems.length === 0
                            ? importWords.readyBadge
                            : hasEmailText
                              ? importWords.rowLabel(row.rowNumber)
                              : undefined;
                        const meta = [
                          hasInvalidRole ? undefined : text.roleName[row.role],
                          statusLabel,
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <li key={row.rowNumber} className="grid grid-cols-1 gap-4 py-12">
                            <div className="flex flex-wrap items-baseline justify-between gap-8">
                              <span className="text-body-sm wrap-anywhere">
                                {row.email || row.rawEmail || importWords.rowLabel(row.rowNumber)}
                              </span>
                              {meta && <span className="text-caption text-ink-soft">{meta}</span>}
                            </div>
                            {problems.length > 0 && (
                              <p className="w-fit max-w-form text-caption text-red-ink">
                                {importWords.problemPrefix(problems.join(' '))}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    <div className="grid justify-items-start">
                      <Button
                        type="button"
                        loading={confirming}
                        aria-disabled={!canConfirm}
                        {...oncePerGesture(() => void confirm())}
                      >
                        {words.confirm}
                      </Button>
                    </div>
                  </div>
                )}
              </KeyboardPlace>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
