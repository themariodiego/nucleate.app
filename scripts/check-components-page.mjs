// Part of pnpm check: the components page is for the local app and the preview only. `pnpm build`
// builds for no named environment, as a production build without its name would, so what it made
// must not carry the page: not its code, not its address. See scripts/lib/build-switches.mjs.
//
// A check that looks for marks proves nothing once the marks are stale: rename the page's folder or
// its address and every build passes. So there is a control. The app is built once more with the
// switch on, and in that build each mark must be found.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = new URL('../apps/web/', import.meta.url);
/** What a build that carries the page has in it: the name of the page's code, and its address. */
const marks = ['components-page', '/components'];

/**
 * The marks found in a build, each with the files that carry it, by the file's name or what is in it.
 * @param {URL} client the folder of a build that the browser is sent
 */
function marksIn(client) {
  const files = readdirSync(client, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => new URL(`${entry.parentPath}/${entry.name}`, 'file://'));
  // A file is named from the build's folder on, so that the folder the checkout is in cannot match.
  const named = files.map((file) => ({
    name: file.pathname.slice(client.pathname.length),
    contents: readFileSync(file, 'utf8'),
  }));
  return {
    files: files.length,
    found: marks.map((mark) => ({
      mark,
      in: named
        .filter(({ name, contents }) => name.includes(mark) || contents.includes(mark))
        .map(({ name }) => name),
    })),
  };
}

/** Builds the app as the preview is built, beside the real build, and answers with where. */
function buildWithThePage() {
  // The build also writes down which build a deploy would send. That stays the real one.
  const deployNote = new URL('.wrangler/deploy/config.json', web);
  const realBuild = readFileSync(deployNote, 'utf8');
  try {
    const built = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', 'dist/control'], {
      cwd: fileURLToPath(web),
      env: { ...process.env, CLOUDFLARE_ENV: 'preview' },
      encoding: 'utf8',
    });
    if (built.status !== 0) throw new Error(`The control build failed.\n${built.stderr}`);
  } finally {
    writeFileSync(deployNote, realBuild);
  }
  return new URL('dist/control/client/', web);
}

const real = marksIn(new URL('dist/client/', web));
const control = marksIn(buildWithThePage());

for (const { mark, in: files } of real.found) {
  for (const file of files) {
    process.stdout.write(`  found    the components page ("${mark}") in ${file}\n`);
    process.exitCode = 1;
  }
}
for (const { mark, in: files } of control.found) {
  if (files.length > 0) continue;
  process.stdout.write(
    `  blind    "${mark}" is not in a build that carries the components page: this check no longer knows the page\n`,
  );
  process.exitCode = 1;
}
if (!process.exitCode) {
  process.stdout.write(
    `  ok       no components page in the ${real.files} files of the build, and the check finds it in a build that has it\n`,
  );
}
