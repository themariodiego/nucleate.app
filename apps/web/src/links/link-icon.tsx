import type { FileLinkKind } from '@nucleate/shared/file-links';
import {
  FileSpreadsheet,
  FileText,
  HardDrive,
  Link2,
  Presentation,
  type LucideIcon,
} from 'lucide-react';
import { fileLinkWords as words } from '../text';

const badgeStyles: Record<FileLinkKind, { icon: LucideIcon; tone: string }> = {
  google_doc: {
    icon: FileText,
    tone: 'bg-blue-tint text-blue-ink outline-blue-tint',
  },
  google_sheet: {
    icon: FileSpreadsheet,
    tone: 'bg-green-tint text-green-ink outline-green-tint',
  },
  google_slides: {
    icon: Presentation,
    // Yellow ink is not for text on light backgrounds (docs/DESIGN.md, section 8).
    tone: 'bg-yellow-tint text-ink outline-yellow-tint',
  },
  google_drive: {
    icon: HardDrive,
    tone: 'bg-purple-tint text-purple-ink outline-purple-tint',
  },
  link: {
    icon: Link2,
    tone: 'bg-line text-ink outline-line',
  },
};

/**
 * Distinct Lucide icon + readable kind pill for Google Docs, Sheets, Slides, Drive and web links.
 * Uses Nucleate palette tints with high-contrast text and a forced-colours outline so neither
 * sighted nor screen-reader users rely on colour alone.
 */
export function LinkKindBadge({ kind }: { kind: FileLinkKind }) {
  const { icon: Glyph, tone } = badgeStyles[kind];
  return (
    <span
      data-link-kind={kind}
      className={`inline-flex w-fit items-center gap-8 rounded-control px-12 py-4 text-caption outline-1 -outline-offset-1 outline-solid ${tone}`}
    >
      <Glyph aria-hidden className="size-16 shrink-0" strokeWidth={1.5} nonScalingStroke />
      <span>{words.kinds[kind]}</span>
    </span>
  );
}
