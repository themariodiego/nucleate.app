// The evidence gallery's one function. It answers every request to the gallery's address with a
// file from the gallery's bucket, and does nothing else: it reads one bucket, writes nothing and
// knows no secret. `pnpm evidence:publish` puts the pages and the videos in the bucket and sends
// this file, as it stands, to the Pages project `nucleate-app-evidence`. So it imports nothing.

/** On every answer: nothing here is to be indexed, and a page may load the gallery's own files only. */
const always = {
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  // A story recorded anew keeps its videos' names, so a browser asks whether its copy is still the one.
  'Cache-Control': 'no-cache',
  // A phone asks for a video a piece at a time.
  'Accept-Ranges': 'bytes',
};

/** No file of the gallery has a longer address: `/na-123/ac12.mp4` is sixteen letters. */
const longestAddress = 200;

/**
 * The parts of Cloudflare's R2 that the gallery reads with.
 * @typedef {{ offset?: number, length?: number, suffix?: number }} Piece which bytes of a file
 * @typedef {object} Held a file as the bucket holds it
 * @property {number} size
 * @property {string} httpEtag
 * @property {Piece} [range] the piece that `body` is, when a piece was asked for
 * @property {ReadableStream | null} [body] none when only the file's description was asked for, or when the asker's copy is current
 * @property {(headers: Headers) => void} writeHttpMetadata writes the file's content type
 * @typedef {object} Bucket
 * @property {(key: string, options?: { range: Headers, onlyIf: Headers }) => Promise<Held | null>} get
 * @property {(key: string) => Promise<Held | null>} head
 */

/**
 * An answer in a line of words.
 * @param {number} status @param {string} words @param {Record<string, string>} [more]
 */
const plain = (status, words, more = {}) =>
  new Response(`${words}\n`, {
    status,
    headers: { ...always, 'Content-Type': 'text/plain; charset=utf-8', ...more },
  });

/**
 * An answer that is a file of the gallery, or a piece of one.
 * @param {Held} held @param {number} status @param {ReadableStream | null} body
 */
function file(held, status, body) {
  const headers = new Headers({ ...always, ETag: held.httpEtag });
  held.writeHttpMetadata(headers);
  if (status === 206 && held.range) {
    const { offset, length, suffix } = held.range;
    const first = suffix === undefined ? (offset ?? 0) : Math.max(held.size - suffix, 0);
    const last = Math.min(first + (suffix ?? length ?? held.size), held.size) - 1;
    headers.set('Content-Range', `bytes ${first}-${last}/${held.size}`);
  }
  return new Response(body, { status, headers });
}

/**
 * The answer for an address that has no file: the gallery's own page for it, once one is published.
 * @param {Bucket} bucket
 */
async function nothingAt(bucket) {
  const page = await bucket.get('404.html');
  return page?.body ? file(page, 404, page.body) : plain(404, 'Nothing is published here yet.');
}

export default {
  /**
   * @param {Request} request @param {{ EVIDENCE: Bucket }} env
   */
  async fetch(request, { EVIDENCE: bucket }) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return plain(405, 'The gallery is for reading.', { Allow: 'GET, HEAD' });
    }
    const { pathname } = new URL(request.url);
    // Every file of the gallery is named in small letters, digits, dots and dashes, in folders that
    // each have a name. An address with an empty part (`//example.com/x`) is no file's, and must
    // never be sent on with a slash added: a browser would read that as an address on another site.
    // Nor is one longer than a file's name can be, which the bucket would refuse with an error.
    const named = /^[a-z0-9._/-]+$/.test(pathname) && !pathname.includes('//');
    if (!named || pathname.length > longestAddress) return nothingAt(bucket);
    // A story's page names its videos beside itself, so its address must end in a slash. What is
    // sent on is a path of this site: it starts with one slash and has no two in a row.
    if (/\/[^/.]+$/.test(pathname)) return plain(308, 'Moved.', { Location: `${pathname}/` });
    const key = pathname.slice(1) + (pathname.endsWith('/') ? 'index.html' : '');

    if (request.method === 'HEAD') {
      const held = await bucket.head(key);
      return held ? file(held, 200, null) : nothingAt(bucket);
    }
    // The asker's copy is current when it carries the file's tag.
    const onlyIf = new Headers();
    const copy = request.headers.get('If-None-Match');
    if (copy) onlyIf.set('If-None-Match', copy);
    const piece = request.headers.has('Range');
    let held;
    try {
      held = await bucket.get(key, { range: request.headers, onlyIf });
    } catch (error) {
      // The bucket refuses a piece that is not in the file.
      if (!piece) throw error;
      const whole = await bucket.head(key);
      if (!whole) return nothingAt(bucket);
      return plain(416, 'The file has no such piece.', {
        'Content-Range': `bytes */${whole.size}`,
      });
    }
    if (!held) return nothingAt(bucket);
    if (!held.body) return file(held, 304, null);
    return file(held, piece && held.range ? 206 : 200, held.body);
  },
};
