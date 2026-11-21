// Reads one of the brand's vector files (brand/nucleate/*.svg) for a script that draws from it.
//
// The brand's rule is that a drawing is used as it is: never recoloured, turned, stretched or
// redrawn (docs/DESIGN.md, section 2). A script can only keep that rule for a file it has read
// whole. So this is a list of everything such a file may hold, which is what the four files of
// 21 November 2026 hold, and nothing else:
//
//   - the XML declaration, as its very first letters;
//   - comments of plain words, which draw nothing: the letters, digits and signs of ASCII, and
//     none of `<`, `>`, `&` or `--`;
//   - one `<svg>`, which says only what `ofTheFrame` lists, each with the one form of value there,
//     and a size of more than nothing and at most `largest` a side;
//   - at most one `<style>`, whose rules each fill one class with the brand's black or its white;
//   - one `<path>` with its outline (`d`), and at most a class that the styles have a rule for.
//
// A file with anything else is refused, with a message that names what was met: another element
// under any name, an attribute that is not listed, a rule of style that could reach the outline
// some other way, an instruction such as `<?xml-stylesheet?>`, a `<!DOCTYPE>`, an entity, text.
// Each could change what a browser draws of a later upload, or make it fetch or run something.
// So the answer for a new kind of file is a person's: read it, and add to the list what it needs.
import { readFileSync } from 'node:fs';

/** Where the brand's files are. Read, never written. */
export const brandFolder = new URL('../../brand/nucleate/', import.meta.url);

/**
 * @typedef {'black' | 'white'} Ink
 * @typedef {object} Drawing what a brand's vector file draws
 * @property {number} width how wide the file says it is, in its own units
 * @property {number} height
 * @property {string} outline the one path's outline, as the file has it between its quotation marks
 * @property {Ink} ink black for light backgrounds ("Positive"), white for dark ones ("Negative")
 */

const number = String.raw`\d+(?:\.\d+)?`;
/**
 * The most a brand drawing measures a side, in its own units: more than ten times the widest of
 * the brand's files, which is 870. A size is written into pages, as the `width` and `height` of
 * the gallery's logotype, so it is never nothing and never a number without end.
 */
const largest = 10_000;
const name = /^[A-Za-z][\w-]*$/;
/** The four spaces of XML. Any other, a no-break space or a byte order mark, is text to a browser. */
const space = String.raw`[ \t\r\n]`;

/** What the `<svg>` of a brand drawing may say, and the one form each value has: its size, and words that change nothing of what is drawn. */
const ofTheFrame = {
  version: /^1\.1$/,
  id: name,
  xmlns: /^http:\/\/www\.w3\.org\/2000\/svg$/,
  'xmlns:xlink': /^http:\/\/www\.w3\.org\/1999\/xlink$/,
  x: /^0px$/,
  y: /^0px$/,
  viewBox: new RegExp(`^0 0 (${number}) (${number})$`),
  // The drawing program's note of the size, in a property no browser reads.
  style: new RegExp(`^enable-background:new 0 0 ${number} ${number};$`),
  'xml:space': /^preserve$/,
};
/** What its `<style>` may say. */
const ofTheStyles = { type: /^text\/css$/ };
/** What its `<path>` may say: the outline, in the letters and numbers of a path from its first move, and a class. */
const ofThePath = {
  d: /^[ \t\r\n]*[Mm][MmZzLlHhVvCcSsQqTtAa\d \t\r\n.,+-]*$/,
  class: name,
};

/** The fills a rule of style may give, and the ink each is. */
const inks = /** @type {Record<string, Ink>} */ ({ '#000000': 'black', '#FFFFFF': 'white' });

const said = String.raw`((?:${space}+[^ \t\r\n=<>"'&/]+="[^"<&]*")*)${space}*`;
/** Every piece a brand drawing is written in. What matches none of them is not part of one. */
const piece = new RegExp(
  [
    `${space}+`,
    // A comment: printable ASCII and the four spaces, without `&` (26), `<` (3C) and `>` (3E).
    String.raw`<!--(?:(?!--)[\t\r\n\x20-\x25\x27-\x3B\x3D\x3F-\x7E])*-->`,
    String.raw`(?<declared><\?xml version="1\.0" encoding="utf-8"\?>)`,
    String.raw`<svg${said.replace('(', '(?<frame>')}>`,
    String.raw`<style${said.replace('(', '(?<styled>')}>(?<rules>[^<&]*)</style>`,
    String.raw`<path${said.replace('(', '(?<path>')}/>`,
    String.raw`(?<end></svg>)`,
  ].join('|'),
  'y',
);
/** One rule of style: a fill for a class. */
const rule = new RegExp(
  String.raw`${space}*\.([A-Za-z][\w-]*)\{fill:(#[0-9A-Fa-f]{6});\}${space}*`,
  'y',
);

/** A value as a message shows it. An outline is some thousand letters: enough of it to find it by. */
const shown = (/** @type {string} */ value) =>
  value.length > 40 ? `${value.slice(0, 40)}…` : value;

/**
 * What stands at the start of `rest`, in words for a person: the thing no brand drawing holds.
 * @param {string} rest
 */
function met(rest) {
  const [instruction, target] = /^<\?([^\s?]*)[^>]*>?/.exec(rest) ?? [];
  if (target === 'xml') return `an XML declaration that is not the brand’s: ${String(instruction)}`;
  if (target !== undefined) return `an instruction, <?${target}?>`;
  if (/^<!DOCTYPE/i.test(rest)) return 'a document type, <!DOCTYPE>';
  if (rest.startsWith('<![CDATA[')) return 'a CDATA section';
  if (rest.startsWith('<!--')) {
    return 'a comment that is not plain: a comment may hold the letters, digits and signs of ASCII, and none of <, >, & or --';
  }
  const [, element] = /^<\/?([^\s/>]+)/.exec(rest) ?? [];
  const ofADrawing = element !== undefined && ['svg', 'style', 'path'].includes(element);
  // An entity stands for words that are written somewhere else: in text, in what an element of a
  // drawing says, or among its rules of style.
  const [, entity] =
    element === undefined || ofADrawing
      ? (/^(?:<style[^>&]*>[^<&]*|<?[^<>&]*)(&[^;\s<>"]{0,24};?)/.exec(rest) ?? [])
      : [];
  if (entity) return `an entity, ${entity}`;
  if (!element) return `text, ${JSON.stringify(/^[^<]{0,24}/.exec(rest)?.[0])}`;
  return ofADrawing
    ? `${element === 'svg' ? 'an' : 'a'} <${element}> that is not written as a brand drawing writes one`
    : `an element, <${element}>`;
}

/**
 * What a brand's vector file draws. Refuses a file that holds anything but what is listed at the
 * top of this module, with a message that begins with `called` and names what was met.
 * @param {string} file the file, as text
 * @param {string} [called] what the message calls the file
 * @returns {Drawing}
 */
export function drawingIn(file, called = 'The brand’s file') {
  /** @param {string} why @returns {never} */
  function refuse(why) {
    throw new Error(`${called} ${why}.`);
  }
  /**
   * What an element says, once each word is found on its list with a value of the form listed.
   * @param {string} words @param {Record<string, RegExp>} list @param {string} element
   */
  function saidBy(words, list, element) {
    /** @type {Map<string, RegExpExecArray>} */
    const found = new Map();
    for (const [, word = '', value = ''] of words.matchAll(/([^ \t\r\n=]+)="([^"]*)"/g)) {
      if (found.has(word)) refuse(`holds ${word} twice on its <${element}>`);
      const allowed = Object.hasOwn(list, word) ? list[word]?.exec(value) : null;
      found.set(word, allowed ?? refuse(`holds ${word}="${shown(value)}" on its <${element}>`));
    }
    return found;
  }
  /**
   * The ink of each class that a `<style>` has a rule for.
   * @param {string} rules what stands between its tags
   */
  function inksIn(rules) {
    /** @type {Map<string, Ink>} */
    const classes = new Map();
    if (!/[^ \t\r\n]/.test(rules)) return classes;
    for (let at = 0; at < rules.length; at = rule.lastIndex) {
      rule.lastIndex = at;
      const [, ofClass, fill = ''] = rule.exec(rules) ?? [];
      if (!ofClass) {
        const [other = ''] = /^[^}]{0,80}\}?/.exec(rules.slice(at).trimStart()) ?? [];
        refuse(`holds a rule of style that is not a fill for a class: "${other}"`);
      }
      const ink = inks[fill.toUpperCase()];
      if (!ink) refuse(`holds a fill that is neither the brand’s black nor its white: ${fill}`);
      if (classes.has(ofClass)) refuse(`holds two rules of style for the class ${ofClass}`);
      classes.set(ofClass, ink);
    }
    return classes;
  }

  /** @type {Map<string, RegExpExecArray> | undefined} */
  let frame;
  /** @type {Map<string, Ink> | undefined} */
  let classes;
  /** @type {Map<string, RegExpExecArray> | undefined} */
  let path;
  let ended = false;
  for (let at = 0; at < file.length; at = piece.lastIndex) {
    piece.lastIndex = at;
    const found = piece.exec(file)?.groups ?? refuse(`holds ${met(file.slice(at))}`);
    if (found.declared && at > 0) refuse('holds an XML declaration that is not at its very start');
    if (found.frame !== undefined) {
      if (frame) refuse('holds a second <svg>');
      frame = saidBy(found.frame, ofTheFrame, 'svg');
    }
    const inside = frame !== undefined && !ended;
    if (found.styled !== undefined) {
      if (!inside) refuse('holds a <style> outside its <svg>');
      if (classes) refuse('holds a second <style>');
      saidBy(found.styled, ofTheStyles, 'style');
      classes = inksIn(found.rules ?? '');
    }
    if (found.path !== undefined) {
      if (!inside) refuse('holds a <path> outside its <svg>');
      if (path) refuse('holds more than one outline');
      path = saidBy(found.path, ofThePath, 'path');
      if (!path.has('d')) refuse('holds a <path> with no outline');
    }
    if (found.end) {
      if (!inside) refuse('holds a </svg> that ends no <svg>');
      ended = true;
    }
  }

  if (!frame) refuse('has no <svg>');
  if (!ended) refuse('has no </svg> at its end');
  if (!frame.has('xmlns')) refuse('does not say that it is an SVG drawing: its <svg> has no xmlns');
  const [size, ...sides] =
    frame.get('viewBox') ?? refuse('does not say how large it is: its <svg> has no viewBox');
  const [width = 0, height = 0] = sides.map(Number);
  if (![width, height].every((side) => side > 0 && side <= largest)) {
    refuse(
      `says a size no brand drawing has, viewBox="${shown(size)}": each side is more than 0 and at most ${String(largest)}`,
    );
  }
  const [outline = ''] = path?.get('d') ?? refuse('holds no outline');
  // An outline with no class is drawn in the black every drawing starts with: nothing a brand
  // drawing may hold reaches it, since its rules of style are for classes alone.
  const [ofClass] = path?.get('class') ?? [];
  const ink =
    ofClass === undefined
      ? 'black'
      : (classes?.get(ofClass) ??
        refuse(`holds an outline of the class ${ofClass}, which its styles have no rule for`));
  return { width, height, outline, ink };
}

/**
 * One of the brand's vector files, as it is, with what it draws: for a script that hands the file
 * on, or takes its outline. Refused if it holds anything a brand drawing may not, or if it does
 * not draw in the ink the script is about to set on a background.
 * @param {string} named the file's name in `brand/nucleate/`
 * @param {Ink} ink
 * @returns {Drawing & { file: string }}
 */
export function brandDrawing(named, ink) {
  const file = readFileSync(new URL(named, brandFolder), 'utf8');
  const drawing = drawingIn(file, named);
  if (drawing.ink !== ink) {
    throw new Error(`${named} draws in ${drawing.ink}, and was asked for in ${ink}.`);
  }
  return { file, ...drawing };
}
