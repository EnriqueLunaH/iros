import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

// Node's Firebase artifact omits Chrome inference. Exercise the actual browser
// build, with Chrome/model and HTTP boundaries supplied by deterministic tests.
await build({ entryPoints: ['tests/hybrid-inference.test.mjs'], bundle: true,
  platform: 'browser', conditions: ['browser'], external: ['node:*'], format: 'esm',
  outfile: '.build/hybrid-runtime.test.mjs', logLevel: 'silent' });
const result = spawnSync(process.execPath, ['--test', '.build/hybrid-runtime.test.mjs', 'tests/product-proposal.test.mjs', 'tests/nano-ui.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
