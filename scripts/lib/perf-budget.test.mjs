import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import {
  formatBundleReport,
  measureClientBundle,
  parseInitialAssets,
  runtimeBudgets,
  sizeBudgets,
} from './perf-budget.mjs';

/** @type {string[]} */
const createdDirs = [];

afterEach(() => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * Creates a temporary built client folder with deterministic pseudo-random (incompressible) or
 * plain contents to test gzip budget boundaries accurately.
 * @param {{ html: string, assets: Record<string, Buffer | string> }} fixture
 */
function makeClientFixture({ html, assets }) {
  const root = mkdtempSync(join(tmpdir(), 'nucleate-perf-budget-'));
  createdDirs.push(root);
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'index.html'), html);
  for (const [name, content] of Object.entries(assets)) {
    writeFileSync(join(root, 'assets', name), content);
  }
  return pathToFileURL(`${root}/`);
}

/**
 * Deterministic incompressible bytes so gzip size is predictable and non-trivial.
 * @param {number} byteLength
 */
function incompressibleBytes(byteLength) {
  const buf = Buffer.alloc(byteLength);
  let state = 0x12345678;
  for (let i = 0; i < byteLength; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    buf[i] = state >>> 24;
  }
  return buf;
}

describe('parseInitialAssets', () => {
  test('extracts and deduplicates initial JS scripts, modulepreloads, and CSS links', () => {
    const html = `<!doctype html>
      <html><head>
        <script type="module" src="/assets/index-1.js"></script>
        <link rel="modulepreload" href="/assets/vendor-2.js">
        <link rel="modulepreload" href="/assets/index-1.js">
        <link rel="stylesheet" href="/assets/index-1.css">
        <link rel="stylesheet" href="/assets/index-1.css">
        <link rel="icon" href="/icon.svg">
      </head></html>`;
    expect(parseInitialAssets(html)).toEqual({
      js: ['assets/index-1.js', 'assets/vendor-2.js'],
      css: ['assets/index-1.css'],
    });
  });

  test('ignores external scripts and non-asset paths', () => {
    const html = `<script src="https://example.com/assets/ext.js"></script><script src="/sw.js"></script>`;
    expect(parseInitialAssets(html)).toEqual({ js: [], css: [] });
  });
});

describe('measureClientBundle', () => {
  const baseHtml = `<!doctype html>
    <html><head>
      <script type="module" src="/assets/index.js"></script>
      <link rel="modulepreload" href="/assets/shared.js">
      <link rel="stylesheet" href="/assets/index.css">
    </head><body><div id="root"></div></body></html>`;

  test('passes when shell JS, CSS, initial transfer, and every lazy route are within budget', () => {
    const dir = makeClientFixture({
      html: baseHtml,
      assets: {
        'index.js': 'console.log("shell");',
        'shared.js': 'export const x = 1;',
        'index.css': 'body{color:#000}',
        'board-screen.js': 'export const Board = () => null;',
        'task-screen.js': incompressibleBytes(4 * 1024),
      },
    });
    const report = measureClientBundle(dir);
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.shell.files).toEqual(['assets/index.js', 'assets/shared.js']);
    expect(report.css.files).toEqual(['assets/index.css']);
    expect(report.routes.map((r) => r.name)).toEqual([
      'assets/board-screen.js',
      'assets/task-screen.js',
    ]);
    expect(report.largestRoute?.name).toBe('assets/task-screen.js');
    expect(report.initialTransfer.size).toBeCloseTo(
      report.html.size + report.shell.size + report.css.size,
      5,
    );
  });

  test('fails when shell JS exceeds the 180 KB gzip budget', () => {
    const dir = makeClientFixture({
      html: baseHtml,
      assets: {
        'index.js': incompressibleBytes(182 * 1024),
        'shared.js': 'export const x = 1;',
        'index.css': 'body{color:#000}',
      },
    });
    const report = measureClientBundle(dir);
    expect(report.ok).toBe(false);
    expect(report.checks.find((c) => c.name === 'shell')?.ok).toBe(false);
    expect(formatBundleReport(report)).toContain('too big  shell:');
  });

  test('fails when any lazy route JS chunk exceeds the 60 KB gzip budget', () => {
    const dir = makeClientFixture({
      html: baseHtml,
      assets: {
        'index.js': 'console.log("shell");',
        'shared.js': 'export const x = 1;',
        'index.css': 'body{color:#000}',
        'heavy-route.js': incompressibleBytes(62 * 1024),
      },
    });
    const report = measureClientBundle(dir);
    expect(report.ok).toBe(false);
    expect(report.routes.find((r) => r.name === 'assets/heavy-route.js')?.ok).toBe(false);
    expect(formatBundleReport(report)).toContain('too big  assets/heavy-route.js:');
  });

  test('fails when CSS exceeds its compressed budget', () => {
    const dir = makeClientFixture({
      html: baseHtml,
      assets: {
        'index.js': 'console.log("shell");',
        'shared.js': 'export const x = 1;',
        'index.css': incompressibleBytes(26 * 1024),
      },
    });
    const report = measureClientBundle(dir);
    expect(report.ok).toBe(false);
    expect(report.checks.find((c) => c.name === 'css')?.ok).toBe(false);
  });

  test('fails when initial transfer exceeds its combined budget even if shell and CSS individually pass', () => {
    const dir = makeClientFixture({
      html: baseHtml,
      assets: {
        'index.js': incompressibleBytes(175 * 1024),
        'shared.js': 'export const x = 1;',
        'index.css': incompressibleBytes(20 * 1024),
      },
    });
    const report = measureClientBundle(dir, {
      ...sizeBudgets,
      initialTransfer: 190,
    });
    expect(report.ok).toBe(false);
    expect(report.checks.find((c) => c.name === 'shell')?.ok).toBe(true);
    expect(report.checks.find((c) => c.name === 'css')?.ok).toBe(true);
    expect(report.checks.find((c) => c.name === 'initial-transfer')?.ok).toBe(false);
  });

  test('fails if index.html references no initial JS or CSS assets', () => {
    const dir = makeClientFixture({
      html: '<!doctype html><html><body></body></html>',
      assets: {},
    });
    const report = measureClientBundle(dir);
    expect(report.ok).toBe(false);
    expect(report.errors).toEqual([
      'index.html references no initial JS assets',
      'index.html references no initial CSS assets',
    ]);
    expect(formatBundleReport(report)).toContain('error    index.html references no initial JS');
  });

  test('exports the exact engineering-guide size and runtime ceilings', () => {
    expect(sizeBudgets.shellJs).toBe(180);
    expect(sizeBudgets.routeJs).toBe(60);
    expect(runtimeBudgets.openMs).toBe(2000);
    expect(runtimeBudgets.tapResponseMs).toBe(100);
    expect(runtimeBudgets.cls).toBe(0.05);
    expect(runtimeBudgets.apiP95Ms).toBe(150);
  });
});
