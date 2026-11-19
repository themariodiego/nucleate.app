// The dark partner of each brand colour: the brand colours themselves are too light to read on white.
const tones = {
  ink: 'text-ink',
  accent: 'text-accent-ink',
  purple: 'text-purple-ink',
};

interface StatProps {
  /** The number, written as it should be read: "1,240", "7". */
  figure: string;
  label: string;
  /** Black, or a brand colour for the one figure of a group that should stand out. */
  tone?: keyof typeof tones;
}

/** A large figure with a small label under it. */
export function Stat({ figure, label, tone = 'ink' }: StatProps) {
  return (
    <div className="grid gap-4">
      <span className={`text-display ${tones[tone]}`}>{figure}</span>
      <span className="text-body-sm text-ink-soft">{label}</span>
    </div>
  );
}
