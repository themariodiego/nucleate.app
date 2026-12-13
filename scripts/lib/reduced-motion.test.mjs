import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collectWebSources } from './a11y-audit.mjs';

const stylesCss = readFileSync(new URL('../../apps/web/src/styles.css', import.meta.url), 'utf8');
const webSrcDir = fileURLToPath(new URL('../../apps/web/src', import.meta.url));

describe('Reduced motion safeguards (NA-80 AC3)', () => {
  it('defines a global @media (prefers-reduced-motion: reduce) rule stopping animations, transitions, and smooth scrolling', () => {
    const reduceBlock = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n {2}\}/.exec(
      stylesCss,
    );
    expect(
      reduceBlock,
      'Expected @media (prefers-reduced-motion: reduce) in styles.css',
    ).toBeTruthy();
    const body = reduceBlock?.[1] ?? '';
    expect(body).toMatch(/animation-name:\s*none\s*!important/);
    expect(body).toMatch(/animation-duration:\s*0s\s*!important/);
    expect(body).toMatch(/transition-property:\s*none\s*!important/);
    expect(body).toMatch(/transition-duration:\s*0s\s*!important/);
    expect(body).toMatch(/scroll-behavior:\s*auto/);
  });

  it('guards every CSS animation, transition, and press-scale utility in TSX with motion-safe:', () => {
    const files = collectWebSources(webSrcDir, /\.tsx?$/);
    /** @type {string[]} */
    const unguarded = [];

    for (const { file, source } of files) {
      const lines = source.split('\n');
      lines.forEach((line, index) => {
        if (/^\s*\/\//.test(line) || /^\s*\*/.test(line)) return;
        const match =
          /(?<!motion-safe:)(?<!:)\b(animate-(?:rise|leave|breathe|spin|pulse|bounce|ping)|transition(?:-(?:colors|opacity|transform|all|shadow))?|duration-(?:fast|base|slow)|scale-pressed)\b/.exec(
            line,
          );
        if (match) {
          // Allow Tailwind chained variants like `motion-safe:enabled:active:scale-pressed`
          const before = line.slice(0, match.index);
          const tokenStart = Math.max(
            before.lastIndexOf(' '),
            before.lastIndexOf("'"),
            before.lastIndexOf('"'),
            before.lastIndexOf('`'),
          );
          const fullClass = line.slice(tokenStart + 1, match.index + match[0].length);
          if (!fullClass.includes('motion-safe:')) {
            unguarded.push(`${file}:${index + 1}: ${fullClass}`);
          }
        }
      });
    }

    expect(unguarded, 'Unguarded motion utilities found in apps/web/src/').toEqual([]);
  });

  it('never triggers smooth scrolling unconditionally in web scripts', () => {
    const files = collectWebSources(webSrcDir, /\.tsx?$/);
    /** @type {string[]} */
    const smoothCalls = [];
    for (const { file, source } of files) {
      if (/behavior:\s*['"]smooth['"]/.test(source) || source.includes('scroll-smooth')) {
        smoothCalls.push(file);
      }
    }
    expect(smoothCalls).toEqual([]);
  });
});
