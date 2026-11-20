// pnpm build:preview: builds the app for the preview, in place of whatever build was there, and
// says whether the deploy command would take that build. It deploys nothing, needs no secret and
// is given none: a build runs the code of every package it is made with, so on GitHub it is a step
// of its own that the Cloudflare token never reaches (.github/workflows/preview.yml).
import { build, builtConfig, refusalToDeployToPreview } from './lib/builds.mjs';

process.stdout.write('Building the app for the preview\n');
build('preview');
// Said here as well, where it costs a second: the deploy command asks again, and it decides.
const refusal = refusalToDeployToPreview(builtConfig());
if (refusal) {
  process.stderr.write(`\nStopped. This build does not go to the preview: ${refusal}.\n`);
  process.exitCode = 1;
}
