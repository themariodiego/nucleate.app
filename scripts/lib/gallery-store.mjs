import { cloudflare, resultOf } from './cloudflare.mjs';
import { galleryBucket } from './published.mjs';

/** The gallery's bucket was created in the EU jurisdiction, and every request about it says so. */
export const inTheEu = { 'cf-r2-jurisdiction': 'eu' };

/** The kinds of file the gallery holds, by the ending of their names, and what a browser is told each is. */
const kinds = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
};

/**
 * What a browser is told a file of the gallery is. A file of no known kind has no place there.
 * @param {string} name
 */
export function kindOf(name) {
  const [, ending = ''] = /\.([a-z0-9]+)$/.exec(name) ?? [];
  const kind = Object.entries(kinds).find(([known]) => known === ending)?.[1];
  if (!kind) throw new Error(`The gallery holds no files like "${name}".`);
  return kind;
}

/**
 * Where a file of the gallery is in Cloudflare's API. This is the one place that names a bucket
 * for writing, and it names the gallery's own: a name that could lead anywhere else, by a `..` or
 * a sign with a meaning in an address, is refused. The account holds a bucket that is not ours.
 * @param {string} name the file's name in the gallery, such as `na-17/ac1.mp4`
 */
export function placeOf(name) {
  if (!/^[a-z0-9][a-z0-9_-]*(\.[a-z0-9]+)*(\/[a-z0-9][a-z0-9_-]*(\.[a-z0-9]+)*)*$/.test(name)) {
    throw new Error(`"${name}" is not the name of a file of the gallery.`);
  }
  return `/r2/buckets/${galleryBucket}/objects/${name}`;
}

/**
 * Puts a file in the gallery's bucket, in place of one of the same name.
 * @param {string} name @param {string | Uint8Array<ArrayBuffer>} contents
 */
export async function put(name, contents) {
  const sent = await cloudflare(placeOf(name), {
    method: 'PUT',
    headers: { ...inTheEu, 'Content-Type': kindOf(name) },
    body: contents,
  });
  await resultOf(sent, `Sending ${name} to the gallery`);
}

/**
 * Reads a file of the gallery from its bucket, as text. `undefined` if the bucket has none.
 * @param {string} name
 */
export async function read(name) {
  const answer = await cloudflare(placeOf(name), { headers: inTheEu });
  if (answer.status === 404) return undefined;
  if (!answer.ok)
    throw new Error(`Reading ${name} from the gallery failed with status ${answer.status}.`);
  return answer.text();
}
