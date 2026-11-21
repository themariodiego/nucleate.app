import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

// The project's own two lint rules, tried on a few lines as if they were the text of a real file.
// The file has to exist: the type-aware rules look it up in the project.
const eslint = new ESLint({ cwd: new URL('..', import.meta.url).pathname });
const component = 'apps/web/src/ui/button.tsx';

/** What the two rules find in `code`, as if it were the text of `file`. */
async function findings(/** @type {string} */ file, /** @type {string} */ code) {
  const [result] = await eslint.lintText(code, { filePath: file });
  const messages = result?.messages ?? [];
  expect(
    messages.filter(({ fatal }) => fatal),
    'The lines could not be read',
  ).toEqual([]);
  return messages
    .filter(({ ruleId }) => ruleId?.startsWith('no-restricted-'))
    .map(({ message }) => message);
}

/**
 * What the first lint waits for, and no later one: ESLint reads eslint.config.js, which loads
 * typescript-eslint and TypeScript, and TypeScript then opens the whole project of tsconfig.json
 * for the type-aware rules. Three seconds on a builder's machine and six on GitHub's, which has two
 * processors and runs the worker's tests beside these.
 */
async function eslintOpensTheProject() {
  await findings(component, '');
}

// The start is paid here, once and by name, so that the limit of a case measures the case. Paid by
// whichever case came first, it failed that case by turns on GitHub's machine. Its own limit is ten
// times the slowest start seen.
const START_LIMIT_MS = 60_000;
beforeAll(eslintOpensTheProject, START_LIMIT_MS);

describe('a class name takes its value from a token', () => {
  it.each(['p-[13px]', 'bg-[#123456]', 'md:w-[720px]', '-mt-[2px]'])('refuses %s', async (name) => {
    const inText = await findings(component, `export const name = 'rounded-pill ${name}';\n`);
    expect(inText).toEqual([expect.stringContaining('goes round the design tokens')]);
    const inTemplate = await findings(component, `export const name = \`${name} \${'p-4'}\`;\n`);
    expect(inTemplate).toHaveLength(1);
  });

  // The same value by two other doors: a property written out whole, and a mark of importance
  // before or after the name.
  it.each([
    '[padding:13px]',
    'hover:[color:#123456]',
    '[--gap:13px]',
    '!p-[13px]',
    'md:!w-[720px]',
    'p-[13px]!',
    '![padding:13px]',
  ])('refuses %s', async (name) => {
    const inText = await findings(component, `export const name = 'rounded-pill ${name}';\n`);
    expect(inText).toEqual([expect.stringContaining('goes round the design tokens')]);
  });

  it.each([
    'p-4 bg-ink',
    'aria-[busy=true]:opacity-50',
    'supports-[display:grid]:grid',
    '[&>p]:mt-4',
    'main[aria-busy="true"]',
    'Press [Enter] to send',
  ])('lets %s through', async (name) => {
    expect(await findings(component, `export const name = '${name}';\n`)).toEqual([]);
  });

  it('is a rule for the app, not for a test that names such a class', async () => {
    expect(await findings('e2e/smoke.spec.ts', "export const name = 'p-[13px]';\n")).toEqual([]);
  });
});

describe('a spec takes `test` from e2e/support/', () => {
  it('refuses `test` from Playwright itself in a spec', async () => {
    const code = "import { expect, test } from '@playwright/test';\nexport { expect, test };\n";
    expect(await findings('e2e/smoke.spec.ts', code)).toEqual([
      expect.stringContaining('Take `test` from e2e/support/evidence'),
    ]);
  });

  // Playwright hands out the same `test` as its default, and on the whole of what it exports.
  it.each([
    "import test from '@playwright/test';\nexport { test };\n",
    "import playwright, { expect } from '@playwright/test';\nexport { expect, playwright };\n",
    "import * as playwright from '@playwright/test';\nexport { playwright };\n",
    "export { test } from '@playwright/test';\n",
    "export { default } from '@playwright/test';\n",
  ])('refuses it by another name: %s', async (code) => {
    expect(await findings('e2e/smoke.spec.ts', code)).toEqual([
      expect.stringContaining('Take `test` from e2e/support/evidence'),
    ]);
  });

  it('lets a spec take `expect` and types from Playwright', async () => {
    const code =
      "import { expect, type Page } from '@playwright/test';\nexport { expect, type Page };\n";
    expect(await findings('e2e/smoke.spec.ts', code)).toEqual([]);
  });

  it('lets the one file that makes the project’s `test` take Playwright’s', async () => {
    const code = "import { test } from '@playwright/test';\nexport { test };\n";
    expect(await findings('e2e/support/evidence.ts', code)).toEqual([]);
  });
});
