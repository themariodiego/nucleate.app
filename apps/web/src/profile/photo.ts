import { photoLimits } from '@nucleate/shared';

/** Why a file cannot be a member's photo. */
export type NotAPhoto = 'not-a-photo' | 'too-large';

/**
 * The picture in a file, turned as the camera says it was held. A browser older than Chrome 112,
 * Firefox 111 or Safari 16 knows the option and not that way of reading, and refuses the call: the
 * file is then read the browser's own way, rather than refused as no photo. Nothing for a file no
 * browser can read.
 */
export async function pictureIn(file: Blob): Promise<ImageBitmap | undefined> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return createImageBitmap(file).catch(() => undefined);
  }
}

/** The qualities a photo is made at, best first, until one is small enough for the server. */
const qualities = [0.85, 0.7, 0.5, 0.3];

/**
 * A photo as the app keeps it, made from a person's file in their own browser: the middle square
 * of the picture, turned as the camera says it was held, 256 pixels wide, drawn anew as a JPEG of
 * a few kilobytes. Nothing of the file goes with it, where it was taken least of all: only what is
 * drawn. Whatever the browser can draw is taken, so the file's own name and type say nothing; a
 * file larger than 10 MB is not read.
 */
export async function smallPhoto(file: File): Promise<Blob | NotAPhoto> {
  if (file.size > photoLimits.mostChosen) return 'too-large';
  const picture = await pictureIn(file);
  if (!picture) return 'not-a-photo';
  const { width, height } = picture;
  const [side, size] = [Math.min(width, height), photoLimits.side];
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const draw = canvas.getContext('2d');
  if (!draw) return 'not-a-photo';
  // A JPEG has no see-through parts: what was see-through is the card's white.
  draw.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--color-surface');
  draw.fillRect(0, 0, size, size);
  draw.drawImage(picture, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
  picture.close();
  for (const quality of qualities) {
    const jpeg = await new Promise<Blob | null>((made) => {
      canvas.toBlob(made, 'image/jpeg', quality);
    });
    if (jpeg && jpeg.size <= photoLimits.mostBytes) return jpeg;
  }
  return 'not-a-photo';
}

/**
 * A photo as a page may show it before the server has it: carried in its own address (`data:`),
 * which the pages' content security policy allows, where it allows no `blob:`.
 */
export const asDataUrl = (jpeg: Blob) =>
  new Promise<string>((read) => {
    const reader = new FileReader();
    reader.onload = () => {
      read(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(jpeg);
  });
