// The names the workflow of the checks (.github/workflows/checks.yml) gives its parts. The tests
// that read a run back from GitHub look for these names, and so does a person on the run's page.

/** The browser tests' step: the check whose failure leaves a screenshot and a trace. */
export const browserTests = 'Browser tests';

/** The checks the first criterion of story 1.4 names, by the names of their steps, in order. */
export const checks = [
  ...['Lint', 'Types', 'Unit and worker tests', 'Database', 'Backlog check and budgets'],
  browserTests,
];

/** The artifact in which a failed run keeps what its browser tests left. */
export const artifactName = 'browser-test-results';
