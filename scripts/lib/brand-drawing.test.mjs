import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { brandDrawing, brandFolder, drawingIn } from './brand-drawing.mjs';

/** A file as the brand's are written, with one thing put in each place a test names. */
const fileWith = ({
  first = '<?xml version="1.0" encoding="utf-8"?>\n',
  frame = '',
  styles = '<style type="text/css">\n\t.st0{fill:#FFFFFF;}\n</style>',
  outline = '<path d="M0,0h10v4z"/>',
  after = '',
} = {}) =>
  `${first}<!-- Generator: a drawing program -->\n` +
  `<svg version="1.1" id="Layer_1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px"\n` +
  `\t viewBox="0 0 10 4" style="enable-background:new 0 0 10 4;" xml:space="preserve"${frame}>\n` +
  `${styles}\n${outline}\n</svg>\n${after}`;

describe('the brand’s four vector files', () => {
  // The symbol and the logotype are written alike: one outline each, and the logotype's holds the
  // symbol and the eight letters. What differs is the ink. The two "Positive" files give their
  // outline no colour, so it is the black every drawing starts with; the two "Negative" files
  // give it a class, and their one rule of style fills that class with white.
  it.each([
    ['Nucleate-Symbol-RGB-Positive.svg', 'black', 206, 122],
    ['Nucleate-Symbol-RGB-Negative.svg', 'white', 206, 122],
    ['Nucleate-Logotype-RGB-Positive.svg', 'black', 870, 122],
    ['Nucleate-Logotype-RGB-Negative.svg', 'white', 870, 122],
  ])('%s is one outline in %s, %i by %i', (name, ink, width, height) => {
    const file = readFileSync(new URL(name, brandFolder), 'utf8');
    const drawing = brandDrawing(name, /** @type {'black' | 'white'} */ (ink));

    expect(drawing).toMatchObject({ file, ink, width, height });
    expect(drawing.outline.length).toBeGreaterThan(500);
    expect(file.split(`d="${drawing.outline}"/>`)).toHaveLength(2);
  });

  it('a file asked for in the ink it does not draw in is refused', () => {
    expect(() => brandDrawing('Nucleate-Logotype-RGB-Positive.svg', 'white')).toThrow(
      'Nucleate-Logotype-RGB-Positive.svg draws in black, and was asked for in white.',
    );
    expect(() => brandDrawing('Nucleate-Symbol-RGB-Negative.svg', 'black')).toThrow(
      'Nucleate-Symbol-RGB-Negative.svg draws in white, and was asked for in black.',
    );
  });
});

describe('what a brand drawing may hold', () => {
  it('a file written as the brand’s are: its size, its outline as it is, and its ink', () => {
    expect(drawingIn(fileWith())).toEqual({
      width: 10,
      height: 4,
      outline: 'M0,0h10v4z',
      ink: 'black',
    });
  });

  it('the least of it: a frame that says it is a drawing and how large, and one outline', () => {
    const least =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20.5 8"><path d="M1,1z"/></svg>';
    expect(drawingIn(least)).toEqual({ width: 20.5, height: 8, outline: 'M1,1z', ink: 'black' });
  });

  it('an outline with a class is drawn in the ink of that class’s rule, white or black', () => {
    const inInk = (/** @type {string} */ colour) =>
      drawingIn(
        fileWith({
          styles: `<style type="text/css">.st0{fill:${colour};}</style>`,
          outline: '<path class="st0" d="M0,0h10v4z"/>',
        }),
      ).ink;

    expect(inInk('#FFFFFF')).toBe('white');
    expect(inInk('#000000')).toBe('black');
  });

  it('a comment draws nothing, wherever it stands between the elements', () => {
    const noted = fileWith({
      outline: '<!-- the outline -->\n<path d="M0,0h10v4z"/>',
      after: '<!-- the end -->\n',
    });
    expect(drawingIn(noted).outline).toBe('M0,0h10v4z');
  });
});

describe('what a brand drawing may not hold: each is refused, and named', () => {
  const path = '<path d="M0,0h10v4z"/>';
  const styled = (/** @type {string} */ rules) => `<style type="text/css">${rules}</style>`;
  const refusalOf = (/** @type {Parameters<typeof fileWith>[0]} */ written) => {
    try {
      drawingIn(fileWith(written), 'The file');
    } catch (error) {
      return error instanceof Error ? error.message : error;
    }
    return 'not refused';
  };

  it.each([
    'path{fill:#FF0000;}',
    '*{opacity:0.5;}',
    '#Layer_1{transform:rotate(10deg);}',
    '.st0{fill:#FFFFFF;stroke:#000000;}',
    '.st0{fill:url(https://elsewhere.example/a.svg#a);}',
    '@import url(https://elsewhere.example/a.css);',
  ])('a rule of style that could reach the outline another way, or fetch: %s', (rules) => {
    expect(refusalOf({ styles: styled(rules) })).toBe(
      `The file holds a rule of style that is not a fill for a class: "${rules}".`,
    );
  });

  it.each([
    'fill="#FF0000"',
    'transform="rotate(10)"',
    'width="100"',
    'preserveAspectRatio="none"',
    'onload="alert(1)"',
  ])('on the frame, beside what a brand drawing says there: %s', (said) => {
    expect(refusalOf({ frame: ` ${said}` })).toBe(`The file holds ${said} on its <svg>.`);
  });

  it.each([
    'fill="#FF0000"',
    'stroke="#000000"',
    'transform="scale(2)"',
    'style="fill:red"',
    'd="url(#a)"',
  ])('on the outline, beside its shape and a class: %s', (said) => {
    expect(refusalOf({ outline: `<path ${said}/>` })).toBe(`The file holds ${said} on its <path>.`);
  });

  it.each(['svg:rect', 'svg:svg', 'circle', 'g', 'use', 'script', 'image', 'foreignObject'])(
    'another element, under whatever name: <%s>',
    (element) => {
      expect(refusalOf({ outline: `${path}<${element} href="#Layer_1"/>` })).toBe(
        `The file holds an element, <${element}>.`,
      );
    },
  );

  const declared = '<?xml version="1.0" encoding="utf-8"?>\n';
  it.each([
    [
      { styles: styled('.st0{fill:#13D6B0;}') },
      'a fill that is neither the brand’s black nor its white: #13D6B0',
    ],
    [
      { styles: styled('.st0{fill:#FFFFFF;}.st0{fill:#000000;}') },
      'two rules of style for the class st0',
    ],
    [{ styles: styled('') + styled('') }, 'a second <style>'],
    [{ styles: '<style media="print"></style>' }, 'media="print" on its <style>'],
    [
      { styles: styled('<![CDATA[.st0{fill:#FFFFFF;}]]>') },
      'a <style> that is not written as a brand drawing writes one',
    ],
    [{ frame: ' version="1.1"' }, 'version twice on its <svg>'],
    [{ outline: `<svg viewBox="0 0 1 1">${path}</svg>` }, 'a second <svg>'],
    [{ after: `<svg viewBox="0 0 1 1">${path}</svg>` }, 'a second <svg>'],
    [{ after: path }, 'a <path> outside its <svg>'],
    [{ outline: `${path}Nucleate` }, 'text, "Nucleate\\n"'],
    [{ outline: `${path}<![CDATA[x]]>` }, 'a CDATA section'],
    [{ first: '\uFEFF' }, 'text, "\uFEFF"'],
    [{ outline: '<path d="h10v4z"/>' }, 'd="h10v4z" on its <path>'],
    [
      { first: `${declared}<?xml-stylesheet href="a.css"?>\n` },
      'an instruction, <?xml-stylesheet?>',
    ],
    [{ first: `${declared}<!DOCTYPE svg [<!ENTITY a "M0,0z">]>\n` }, 'a document type, <!DOCTYPE>'],
    [{ first: `\n${declared}` }, 'an XML declaration that is not at its very start'],
    [
      { first: declared.replace('utf-8', 'utf-16') },
      `an XML declaration that is not the brand’s: ${declared.replace('utf-8', 'utf-16').trim()}`,
    ],
    [{ outline: path + path }, 'more than one outline'],
    [{ outline: '<path d="M0,0z" d="M1,1z"/>' }, 'd twice on its <path>'],
    [{ outline: '<path D="M0,0z"/>' }, 'D="M0,0z" on its <path>'],
    [{ frame: ' viewbox="0 0 10 4"' }, 'viewbox="0 0 10 4" on its <svg>'],
    [
      { outline: '<path d = "M0,0z"/>' },
      'a <path> that is not written as a brand drawing writes one',
    ],
    [{ outline: `${path}<SVG/>` }, 'an element, <SVG>'],
    [{ after: styled('') }, 'a <style> outside its <svg>'],
    [{ after: '</svg>' }, 'a </svg> that ends no <svg>'],
    [{ after: 'Nucleate' }, 'text, "Nucleate"'],
    [{ outline: '' }, 'no outline'],
    [{ outline: '<path class="st0"/>' }, 'a <path> with no outline'],
    [
      { outline: `<path d="M0,0${'h1e1'.repeat(20)}"/>` },
      'd="M0,0h1e1h1e1h1e1h1e1h1e1h1e1h1e1h1e1h1e1…" on its <path>',
    ],
    [
      { outline: '<path class="st9" d="M0,0z"/>' },
      'an outline of the class st9, which its styles have no rule for',
    ],
    [{ outline: '<path d="&outline;"/>' }, 'an entity, &outline;'],
    [{ styles: styled('.st0{fill:&white;}') }, 'an entity, &white;'],
    [{ outline: `${path}&amp;` }, 'an entity, &amp;'],
    [
      { outline: '<path d="M0,0z"></path>' },
      'a <path> that is not written as a brand drawing writes one',
    ],
  ])('%o: %s', (written, met) => {
    expect(refusalOf(written)).toBe(`The file holds ${met}.`);
  });

  // A comment is plain: the letters, digits and signs of ASCII with XML's four spaces, and none
  // of `<`, `>`, `&` or `--`. Markup inside one is a drawing to a reader that takes the comment's
  // end differently, and a browser draws nothing of a file with a letter XML forbids.
  it.each([
    ['markup after what another reader takes for its end', '<!--><script>alert(1)</script>-->'],
    ['an element', '<!-- <svg onload="alert(1)"> -->'],
    ['an entity', '<!-- &outline; -->'],
    ['two dashes', '<!-- a -- b -->'],
    ['the letter U+0000', '<!-- \u0000 -->'],
    ['the letter U+000B', '<!-- \u000B -->'],
    ['the letter U+FFFE', '<!-- ￾ -->'],
    ['a letter beyond ASCII', '<!-- café -->'],
    ['no end', '<!-- the outline'],
  ])('a comment with %s', (_, comment) => {
    expect(refusalOf({ outline: `${comment}\n${path}` })).toBe(
      'The file holds a comment that is not plain: a comment may hold the letters, digits and ' +
        'signs of ASCII, and none of <, >, & or --.',
    );
  });

  it.each([
    ['nothing', '0 0 0 0'],
    ['no width', '0 0 0 4'],
    ['no height', '0 0 10 0.0'],
    ['a width past the largest', '0 0 10001 4'],
    ['a height past the largest', '0 0 10 10000.5'],
    ['a width of four hundred digits', `0 0 ${'9'.repeat(400)} 4`],
  ])('a size of %s', (_, viewBox) => {
    const sized = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${path}</svg>`;
    const shown = viewBox.length > 40 ? `${viewBox.slice(0, 40)}…` : viewBox;
    expect(() => drawingIn(sized, 'The file')).toThrow(
      `The file says a size no brand drawing has, viewBox="${shown}": each side is more than 0 and at most 10000.`,
    );
  });

  it('a size up to the largest: 10000 a side, more than ten times the brand’s widest file', () => {
    const sized = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10000 0.5">${path}</svg>`;
    expect(drawingIn(sized)).toMatchObject({ width: 10000, height: 0.5 });
  });

  const frame = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 4">';
  it.each([
    [
      `${frame.replace(' viewBox="0 0 10 4"', '')}${path}</svg>`,
      'does not say how large it is: its <svg> has no viewBox',
    ],
    [
      `${frame.replace('0 0 10 4', '5 5 10 4')}${path}</svg>`,
      'holds viewBox="5 5 10 4" on its <svg>',
    ],
    [
      `<svg viewBox="0 0 10 4">${path}</svg>`,
      'does not say that it is an SVG drawing: its <svg> has no xmlns',
    ],
    [
      `${frame.replaceAll('"', "'")}${path}</svg>`,
      'holds an <svg> that is not written as a brand drawing writes one',
    ],
    [
      `${frame.replace('>', ' style="fill:red">')}${path}</svg>`,
      'holds style="fill:red" on its <svg>',
    ],
    [`${frame}${path}`, 'has no </svg> at its end'],
    [`${path}</svg>`, 'holds a <path> outside its <svg>'],
    [`<style></style>${frame}${path}</svg>`, 'holds a <style> outside its <svg>'],
    [`</svg>${frame}${path}</svg>`, 'holds a </svg> that ends no <svg>'],
    [
      `<SVG xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 4">${path}</SVG>`,
      'holds an element, <SVG>',
    ],
    ['', 'has no <svg>'],
  ])('%s: %s', (file, refusal) => {
    expect(() => drawingIn(file, 'The file')).toThrow(`The file ${refusal}.`);
  });
});
