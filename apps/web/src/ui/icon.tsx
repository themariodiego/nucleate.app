import type { LucideIcon } from 'lucide-react';

/** A line icon from the one icon set, at the design guide's 1.5 pixel stroke. Decoration beside a word. */
export function Icon({ icon: Glyph }: { icon: LucideIcon }) {
  return <Glyph aria-hidden className="size-16 shrink-0" strokeWidth={1.5} nonScalingStroke />;
}
