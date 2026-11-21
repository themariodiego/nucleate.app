// Makes the demo board in a checkout of its own, with a stand-in for GitHub beside it, and prints
// where both are, a `name=folder` to a line, as a step of a workflow hands a value to the next.
// The rehearsal of .github/workflows/acceptance.yml runs the acceptance step there.
import { demoCheckout } from './lib/demo-board.mjs';

const { checkout, origin } = demoCheckout();
process.stdout.write(`checkout=${checkout}\norigin=${origin}\n`);
