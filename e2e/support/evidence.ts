import { spawn } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';
import { test, type Page } from '@playwright/test';

const style = `
  body { margin: 40px; font: 15px/1.4 Arial, Helvetica, sans-serif; }
  h1 { font-size: 24px; font-weight: 400; }
  h2 { margin: 24px 0 8px; font: 15px/1.4 monospace; }
  p { margin: 24px 0 0; font-style: italic; }
  pre { margin: 0; padding: 16px; border: 1px solid; border-radius: 16px; white-space: pre-wrap; }
`;

/**
 * Opens a plain page for a criterion that is about a terminal or data, not a screen. It shows the
 * real output, so that the recording shows it. Tests assert on the result itself, never on this page.
 */
export async function openEvidencePage(page: Page, title: string): Promise<void> {
  await page.setContent(
    `<!doctype html><title>${title}</title><style>${style}</style><h1>${title}</h1>`,
  );
}

/** In the recording, keeps what was just shown on screen long enough to read. */
export async function hold(page: Page): Promise<void> {
  if (test.info().project.name === 'evidence') await page.waitForTimeout(3000);
}

async function addBlock(page: Page, heading: string) {
  const block = await page.evaluateHandle((text) => {
    const title = document.createElement('h2');
    title.textContent = text;
    const output = document.createElement('pre');
    document.body.append(title, output);
    return output;
  }, heading);
  return (text: string) =>
    block.evaluate((output, more) => {
      output.append(more);
      output.scrollIntoView({ block: 'end' });
    }, text);
}

/** Shows a piece of real data on the evidence page. */
export async function show(page: Page, heading: string, text: string): Promise<void> {
  const append = await addBlock(page, heading);
  await append(text);
  await hold(page);
}

/** Says something in the test's own words, set apart from what a command printed. */
export async function caption(page: Page, text: string): Promise<void> {
  await page.evaluate((words) => {
    const note = document.createElement('p');
    note.textContent = words;
    document.body.append(note);
    note.scrollIntoView({ block: 'end' });
  }, text);
  await hold(page);
}

/**
 * Runs a real command, without a shell, and shows its output on the evidence page as it arrives.
 * The command is the program and its arguments, one each, so a path with a space stays one path.
 */
export async function run(
  page: Page,
  [file, ...args]: readonly [string, ...string[]],
  { cwd, env }: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<{ exitCode: number | null; output: string }> {
  const append = await addBlock(page, `$ ${[file, ...args].join(' ')}`);
  const child = spawn(file, args, {
    cwd,
    env: { ...process.env, FORCE_COLOR: '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  let shown = Promise.resolve();
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk: Buffer) => {
      const text = stripVTControlCharacters(chunk.toString());
      output += text;
      shown = shown.then(() => append(text));
    });
  }
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  await shown;
  await append(`\n[exit code ${exitCode}]`);
  await hold(page);
  return { exitCode, output };
}
