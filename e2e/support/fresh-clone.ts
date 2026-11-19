import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { startDevServer } from '../../scripts/lib/dev-server.mjs';
import { test as base, run, withCaptions } from './evidence';

const repository = join(import.meta.dirname, '../..');

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => {
        resolve(port);
      });
    });
  });

interface FreshClone {
  /** Where the clone is. */
  cwd: string;
  /** An address of its own, so that it runs beside the checkout under test. */
  env: { APP_ORIGIN: string };
  /** Runs `pnpm dev` in the clone until the test ends, and answers with its address. */
  startApp: () => Promise<string>;
  /** Ends the clone's `pnpm dev`, so that it can be started again on what the clone holds now. */
  stopApp: () => Promise<void>;
}

/**
 * `freshClone()` clones the committed work into an empty folder outside the repository, as a
 * newcomer would get it, and shows the clone on the evidence page. The folder and anything started
 * in it are gone when the test ends.
 */
export const test = base.extend<{ freshClone: () => Promise<FreshClone> }>({
  freshClone: async ({ page }, use) => {
    const cleanUp: (() => Promise<void>)[] = [];
    await use(async () => {
      const cwd = await mkdtemp(join(tmpdir(), 'nucleate-fresh-clone-'));
      cleanUp.push(() => rm(cwd, { recursive: true, force: true }));
      expect((await run(page, ['git', 'clone', repository, cwd])).exitCode).toBe(0);
      const origin = `http://localhost:${await freePort()}`;
      let stopApp = () => Promise.resolve();
      cleanUp.push(() => stopApp());
      const startApp = async () => {
        stopApp = (await startDevServer({ cwd, origin })).stop;
        return origin;
      };
      return { cwd, env: { APP_ORIGIN: origin }, startApp, stopApp: () => stopApp() };
    });
    for (const step of cleanUp.reverse()) await step();
  },
});
// A `test` made by `extend` has steps of its own: these get their captions too.
withCaptions(test);
