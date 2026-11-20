// Node's own `fetch` asks no proxy unless Node was told to when it started. A cloud session
// reaches the internet through one only. So a script that calls out imports this file first:
// where a proxy is set and Node was not told, the script starts itself again, told.
import { spawnSync } from 'node:child_process';

if ((process.env.HTTPS_PROXY ?? process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const { status } = spawnSync(process.execPath, process.argv.slice(1), {
    stdio: 'inherit',
    // Node calls its proxy support experimental on every start. That is not news to the reader.
    env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' },
  });
  process.exit(status ?? 1);
}
