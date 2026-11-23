import { useState } from 'react';

const sizes = {
  small: 'size-48 text-body',
  medium: 'size-64 text-title-sm',
  large: 'size-96 text-title',
};

/** The first letter of the first two words of a name, as capitals: "Gudrun Example" is "GE". */
export const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toLocaleUpperCase();

/**
 * A member's photo, round and in black and white: 48 pixels in a list, 64 in a form, 96 on a person's page, which makes many different photos look like
 * one team (docs/DESIGN.md, section 2). Without a photo, the first letters of their name on the
 * green tint, which a screen reader leaves out: the name stands beside it, and a name that is not
 * said yet has no letters. `alt` says whose photo.
 */
export function Avatar({
  name,
  src,
  alt,
  size = 'medium',
}: {
  name: string;
  src: string | undefined;
  alt: string;
  size?: keyof typeof sizes;
}) {
  // A photo that cannot be loaded, such as one replaced a moment ago, gives way to the letters.
  const [failed, setFailed] = useState<string>();
  const shape = `${sizes[size]} shrink-0 rounded-control`;
  if (src && src !== failed)
    return (
      <img
        src={src}
        alt={alt}
        className={`${shape} bg-line object-cover grayscale`}
        onError={() => {
          setFailed(src);
        }}
      />
    );
  // Before a name is said there are no letters, and the disc is the quiet grey of an empty place.
  const letters = initialsOf(name);
  const fill = letters ? 'bg-accent-tint text-accent-ink' : 'bg-line';
  return (
    <span aria-hidden className={`${shape} inline-flex items-center justify-center ${fill}`}>
      {letters}
    </span>
  );
}
