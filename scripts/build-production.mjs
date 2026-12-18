// pnpm build:production: builds the app for production (`dk.nucleate.app`), in place of whatever
// build was there, stripping `CLOUDFLARE_API_TOKEN` from the build environment and checking that
// the built Worker configuration matches production's requirements. It deploys nothing.
import { build, builtConfig, refusalToDeployToProduction } from './lib/builds.mjs';
import { refusalForProductionArtifact } from './lib/production-deploy.mjs';

process.stdout.write('Building the app for production\n');
build('production');
const config = builtConfig();
const refusal = refusalToDeployToProduction(config) ?? refusalForProductionArtifact(config);
if (refusal) {
  process.stderr.write(`\nStopped. This build does not go to production: ${refusal}.\n`);
  process.exitCode = 1;
}
