/** @typedef {{ ok: boolean, what: string, fix: string }} Check something this project needs, and how to get it */

/** @param {string} found @param {string} needed versions such as "22.13" */
const isAtLeast = (found, needed) => found.localeCompare(needed, 'en', { numeric: true }) >= 0;

/**
 * @param {string} found the running Node version
 * @param {string} needed the oldest version package.json accepts
 * @returns {Check}
 */
export function checkNode(found, needed) {
  return {
    ok: isAtLeast(found, needed),
    what: `Node ${needed} or newer (this machine has ${found})`,
    fix: 'Install Node 22 from https://nodejs.org, or with your version manager.',
  };
}

/**
 * @param {string | undefined} found what `pnpm --version` printed, if the command exists
 * @param {string} pinned the version package.json pins; any pnpm of that major version switches to it
 * @returns {Check}
 */
export function checkPnpm(found, pinned) {
  const major = pinned.split('.', 1).join();
  return {
    ok: found !== undefined && isAtLeast(found, major),
    what: `pnpm ${major} or newer (this machine has ${found ?? 'none'})`,
    fix: `Run \`npm install --global pnpm@${pinned}\`.`,
  };
}

/**
 * @param {string | undefined} chromium where Playwright looks for its browser, if Playwright is installed
 * @param {(path: string) => boolean} exists
 * @returns {Check[]}
 */
export function checkPackagesAndBrowser(chromium, exists) {
  const packages = {
    ok: chromium !== undefined,
    what: 'The packages of this project',
    fix: 'Run `pnpm app:setup`.',
  };
  if (chromium === undefined) return [packages];
  const browser = {
    ok: exists(chromium),
    what: 'Chromium, the browser the tests run in',
    fix: 'Run `pnpm exec playwright install chromium`.',
  };
  return [packages, browser];
}

/**
 * A recorded test is cut into its videos with ffmpeg, and story 1.3's tests read videos back with
 * ffprobe, which comes with it.
 * @param {string | undefined} encoders what `ffmpeg -encoders` printed, if the command exists
 * @param {boolean} ffprobe whether the `ffprobe` command exists
 * @returns {Check[]}
 */
export function checkVideoTools(encoders, ffprobe) {
  const fix =
    'Install ffmpeg: `brew install ffmpeg` on a Mac, `apt install ffmpeg` on Debian or Ubuntu, ' +
    'or from https://ffmpeg.org/download.html.';
  const ok = ['libx264', 'libvpx-vp9'].every((encoder) => encoders?.includes(encoder));
  const has = encoders === undefined ? 'none' : ok ? 'one' : 'one without them';
  return [
    {
      ok,
      what: `ffmpeg with H.264 and VP9, which cuts the videos of recorded tests (this machine has ${has})`,
      fix,
    },
    { ok: ffprobe, what: 'ffprobe, which reads a video back in the browser tests', fix },
  ];
}

/**
 * Story 1.4's browser test opens two zip files with the `unzip` command: the trace a failed test
 * leaves, and the artifact a failed run keeps on GitHub.
 * @param {boolean} found whether the `unzip` command exists
 * @returns {Check}
 */
export function checkUnzip(found) {
  return {
    ok: found,
    what: 'unzip, which opens the trace of a failed browser test',
    fix: 'Install unzip: `apt install unzip` on Debian or Ubuntu. A Mac comes with it.',
  };
}

/**
 * The report a person reads: one line per check, with the fix under anything missing.
 * @param {Check[]} checks
 */
export function report(checks) {
  const lines = checks.map(({ ok, what, fix }) =>
    ok ? `  ok       ${what}` : `  missing  ${what}\n           Fix: ${fix}`,
  );
  const verdict = checks.every((check) => check.ok)
    ? 'Everything this project needs is here.'
    : 'Fix what is missing, then run `pnpm app:doctor` again.';
  return `${lines.join('\n')}\n\n${verdict}\n`;
}
