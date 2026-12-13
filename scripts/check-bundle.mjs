// Part of pnpm check: fails when the built app is heavier than docs/ENGINEERING.md, section 4, allows.
import { formatBundleReport, measureClientBundle } from './lib/perf-budget.mjs';

const client = new URL('../apps/web/dist/client/', import.meta.url);
const report = measureClientBundle(client);
process.stdout.write(formatBundleReport(report));
process.exitCode = report.ok ? 0 : 1;
