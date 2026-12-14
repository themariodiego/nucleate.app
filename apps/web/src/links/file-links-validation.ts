import { fileLinkLimits, fileLinkTitleSchema, isSafeFileLink } from '@nucleate/shared/file-links';
import { fileLinkWords as words } from '../text/file-links';

/** Validates a pasted link URL for inline form feedback, returning an error sentence or undefined. */
export function urlErrorOf(raw: string): string | undefined {
  return isSafeFileLink(raw.trim()) ? undefined : words.errors.badUrl;
}

/** Validates an attached link title, returning the inline error sentence or undefined when valid. */
export function titleErrorOf(raw: string): string | undefined {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return words.errors.missingTitle;
  if (trimmed.length > fileLinkLimits.title) return words.errors.titleTooLong;
  if (!fileLinkTitleSchema.safeParse(raw).success) return words.errors.missingTitle;
  return undefined;
}
