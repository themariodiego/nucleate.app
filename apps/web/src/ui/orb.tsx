const variants = { focus: 'orb-focus', rank: 'orb-rank', events: 'orb-events' };

/**
 * The app's one flourish: a soft sphere that breathes slowly, and is still where motion is not
 * welcome. Decoration, so hidden from assistive technology. It is as wide as the space it is given.
 */
export function Orb({ variant }: { variant: keyof typeof variants }) {
  return <div aria-hidden className={`orb ${variants[variant]} motion-safe:animate-breathe`} />;
}
