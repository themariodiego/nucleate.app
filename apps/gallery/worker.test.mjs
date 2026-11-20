import { expect, test } from 'vitest';
import gallery from './_worker.js';

const video = new Uint8Array(1000).map((_, at) => at % 251);

/**
 * A stand-in for the gallery's bucket that answers as Cloudflare's R2 is documented to: a piece
 * when a piece is asked for, no body when the asker's copy is current, and a refusal of a piece
 * that is not in the file. It can only be read. That the real bucket answers so is asked of the
 * gallery itself, in e2e/na-17.spec.ts.
 * @param {Record<string, { type: string, bytes: Uint8Array<ArrayBuffer> }>} files
 */
function bucketWith(files) {
  /** @type {string[]} */
  const asked = [];
  /** @param {string} key @param {{ range: Headers, onlyIf: Headers }} [options] */
  const held = (key, options) => {
    asked.push(key);
    const found = files[key];
    if (!found) return null;
    const { type, bytes } = found;
    const httpEtag = `"${key}-${bytes.length}"`;
    const description = {
      size: bytes.length,
      httpEtag,
      writeHttpMetadata: (/** @type {Headers} */ headers) => {
        headers.set('Content-Type', type);
      },
    };
    if (!options) return { ...description, body: new Blob([bytes]).stream() };
    if (options.onlyIf.get('If-None-Match') === httpEtag) return description;
    const [, first = '', last = ''] =
      /^bytes=(\d*)-(\d*)$/.exec(options.range.get('Range') ?? '') ?? [];
    if (first === '' && last === '') return { ...description, body: new Blob([bytes]).stream() };
    if (Number(first) >= bytes.length)
      throw new RangeError('The requested range is not satisfiable');
    const range =
      first === ''
        ? { suffix: Number(last) }
        : { offset: Number(first), ...(last && { length: Number(last) - Number(first) + 1 }) };
    const from = first === '' ? bytes.length - Number(last) : Number(first);
    const to = first === '' || last === '' ? bytes.length : Number(last) + 1;
    return { ...description, range, body: new Blob([bytes.slice(from, to)]).stream() };
  };
  return {
    asked,
    get: (
      /** @type {string} */ key,
      /** @type {{ range: Headers, onlyIf: Headers } | undefined} */ options,
    ) => Promise.resolve().then(() => held(key, options)),
    head: (/** @type {string} */ key) => {
      const found = held(key);
      return Promise.resolve(found && { ...found, body: null });
    },
  };
}

const text = (/** @type {string} */ words) => new TextEncoder().encode(words);
const published = () =>
  bucketWith({
    'index.html': { type: 'text/html; charset=utf-8', bytes: text('<h1>Evidence</h1>') },
    '404.html': { type: 'text/html; charset=utf-8', bytes: text('<h1>Nothing here</h1>') },
    'na-3/index.html': { type: 'text/html; charset=utf-8', bytes: text('<h1>1.1</h1>') },
    'na-3/ac1.mp4': { type: 'video/mp4', bytes: video },
  });

/**
 * @param {string} path @param {{ method?: string, headers?: Record<string, string> }} [how]
 * @param {ReturnType<typeof bucketWith>} [bucket]
 */
async function ask(path, how = {}, bucket = published()) {
  const answer = await gallery.fetch(new Request(`https://gallery.example${path}`, how), {
    EVIDENCE: bucket,
  });
  return { answer, asked: bucket.asked };
}

test('the gallery’s address shows its first page, and a story’s address shows the story’s page', async () => {
  const { answer: index } = await ask('/');
  expect(index.status).toBe(200);
  expect(index.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
  expect(await index.text()).toBe('<h1>Evidence</h1>');

  const { answer: story } = await ask('/na-3/');
  expect(await story.text()).toBe('<h1>1.1</h1>');
});

test('a story’s address without its last slash leads to the one with it, where its videos are found', async () => {
  const { answer } = await ask('/na-3');

  expect(answer.status).toBe(308);
  expect(answer.headers.get('Location')).toBe('/na-3/');
});

test('a video is served whole, or in the piece a phone asks for', async () => {
  const { answer: whole } = await ask('/na-3/ac1.mp4');
  expect(whole.status).toBe(200);
  expect(whole.headers.get('Content-Type')).toBe('video/mp4');
  expect(whole.headers.get('Accept-Ranges')).toBe('bytes');
  expect(new Uint8Array(await whole.arrayBuffer())).toEqual(video);

  for (const [range, said, bytes] of /** @type {const} */ ([
    ['bytes=0-99', 'bytes 0-99/1000', video.slice(0, 100)],
    ['bytes=900-', 'bytes 900-999/1000', video.slice(900)],
    ['bytes=-10', 'bytes 990-999/1000', video.slice(990)],
    ['bytes=990-2000', 'bytes 990-999/1000', video.slice(990)],
  ])) {
    const { answer: piece } = await ask('/na-3/ac1.mp4', { headers: { Range: range } });
    expect(piece.status, range).toBe(206);
    expect(piece.headers.get('Content-Range'), range).toBe(said);
    expect(piece.headers.get('Content-Type')).toBe('video/mp4');
    expect(new Uint8Array(await piece.arrayBuffer()), range).toEqual(bytes);
  }
});

test('a piece that is not in the file is refused, with the file’s size', async () => {
  const { answer } = await ask('/na-3/ac1.mp4', { headers: { Range: 'bytes=5000-' } });

  expect(answer.status).toBe(416);
  expect(answer.headers.get('Content-Range')).toBe('bytes */1000');
});

test('a browser that holds the current copy is told so, and sent nothing again', async () => {
  const { answer: first } = await ask('/na-3/ac1.mp4');
  const tag = first.headers.get('ETag') ?? '';
  expect(first.headers.get('Cache-Control')).toBe('no-cache');

  const { answer: again } = await ask('/na-3/ac1.mp4', { headers: { 'If-None-Match': tag } });
  expect(again.status).toBe(304);
  expect(await again.text()).toBe('');
});

test('HEAD describes a file and sends none of it', async () => {
  const { answer } = await ask('/na-3/ac1.mp4', { method: 'HEAD' });

  expect(answer.status).toBe(200);
  expect(answer.headers.get('Content-Type')).toBe('video/mp4');
  expect(await answer.text()).toBe('');
});

test('an address with no file answers 404 with the gallery’s own page, and odd addresses never reach the bucket', async () => {
  const { answer: missing } = await ask('/na-99/');
  expect(missing.status).toBe(404);
  expect(await missing.text()).toBe('<h1>Nothing here</h1>');

  for (const odd of ['/NA-3/', '/na-3/ac1.mp4%00', '/%2e%2e%2fsecret', '/a b/']) {
    const { answer, asked } = await ask(odd);
    expect(answer.status, odd).toBe(404);
    expect(asked, odd).toEqual(['404.html']);
  }
});

test('an address with an empty part leads nowhere: the gallery never sends a visitor to another site', async () => {
  // A browser reads `//example.com/x/` in a Location as an address on another site.
  // And a backslash at its start as a second slash.
  const odd = ['//example.com/x', '//example.com', '/\\example.com', '/na-3//x', '//', '///na-3'];
  for (const address of odd) {
    const { answer, asked } = await ask(address);
    expect(answer.status, address).toBe(404);
    expect(answer.headers.get('Location'), address).toBeNull();
    expect(asked, address).toEqual(['404.html']);
  }
});

test('an address longer than any file’s name is not asked of the bucket', async () => {
  const { answer, asked } = await ask(`/${'a'.repeat(2000)}/`);

  expect(answer.status).toBe(404);
  expect(asked).toEqual(['404.html']);
});

test('before anything is published, every address says so in a line', async () => {
  const { answer } = await ask('/', {}, bucketWith({}));

  expect(answer.status).toBe(404);
  expect(await answer.text()).toBe('Nothing is published here yet.\n');
});

test('the gallery is for reading: anything else is refused before the bucket is asked', async () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const { answer, asked } = await ask('/na-3/ac1.mp4', { method });
    expect(answer.status, method).toBe(405);
    expect(answer.headers.get('Allow')).toBe('GET, HEAD');
    expect(asked).toEqual([]);
  }
});

test('every answer asks not to be indexed and lets a page load the gallery’s own files only', async () => {
  const answers = [
    await ask('/'),
    await ask('/na-3'),
    await ask('/na-3/ac1.mp4', { headers: { Range: 'bytes=0-9' } }),
    await ask('/na-3/ac1.mp4', { headers: { Range: 'bytes=5000-' } }),
    await ask('/na-99/'),
    await ask('/', {}, bucketWith({})),
    await ask('/', { method: 'POST' }),
  ];

  for (const { answer } of answers) {
    expect(answer.headers.get('X-Robots-Tag'), String(answer.status)).toBe('noindex, nofollow');
    expect(answer.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(answer.headers.get('Content-Security-Policy')).toContain(
      "default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'",
    );
  }
});
