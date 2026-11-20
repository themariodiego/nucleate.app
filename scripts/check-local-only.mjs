// Part of pnpm check: the components page and the Worker's demo routes, the demo sign-in among
// them, are for the local app and the preview only. `pnpm build` builds for no named environment,
// as a production build without its name would, so what it made must carry neither: not their
// code, not their addresses, not the demo people. See scripts/lib/build-switches.mjs.
//
// A check that looks for marks proves nothing once the marks are stale: rename a folder or an
// address and every build passes. So there is a control. The app is built once more with the
// switch on, and in that build each mark must be found.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = new URL('../apps/web/', import.meta.url);
/** What a build that carries them has in it, for each part of a build. */
const marks = {
  // The components page: the name of its code, and its address.
  client: ['components-page', '/components'],
  // The demo routes: the door of the demo sign-in, and the domain of the demo people's emails.
  // Both are written in the demo module alone. (The Worker's first file names `/api/demo`, and a
  // source map quotes that file whole, so that address would be found in a build without the routes.)
  nucleate_app: ['/session/:person', 'nucleate.test'],
};

/**
 * The marks found in a build, each with the files that carry it, by the file's name or what is in it.
 * @param {URL} build the folder a build was written to
 */
function marksIn(build) {
  const root = fileURLToPath(build);
  return Object.entries(marks).flatMap(([part, wanted]) => {
    // A file is named from the build's folder on, so that the folder the checkout is in cannot match.
    const files = readdirSync(join(root, part), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((file) => ({ name: relative(root, file), contents: readFileSync(file, 'utf8') }));
    return wanted.map((mark) => ({
      mark,
      in: files
        .filter(({ name, contents }) => name.includes(mark) || contents.includes(mark))
        .map(({ name }) => name),
    }));
  });
}

/** Builds the app as the preview is built, beside the real build, and answers with where. */
function buildForPreview() {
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
  return new URL('dist/control/', web);
}

const real = marksIn(new URL('dist/', web));
const control = marksIn(buildForPreview());

for (const { mark, in: files } of real) {
  for (const file of files) {
    process.stdout.write(
      `  found    "${mark}" in ${file}: this build carries what is for local and preview only\n`,
    );
    process.exitCode = 1;
  }
}
for (const { mark, in: files } of control) {
  if (files.length > 0) continue;
  process.stdout.write(
    `  blind    "${mark}" is not in a build for the preview: this check no longer knows what to look for\n`,
  );
  process.exitCode = 1;
}
if (!process.exitCode) {
  process.stdout.write(
    '  ok       no components page and no demo routes in the build, and the check finds both in a build for the preview\n',
  );
}
