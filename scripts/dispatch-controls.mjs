import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

for (const variant of ['basic', 'locale', 'upload', 'download', 'stream', 'presence', 'diagnostics']) {
  const name = `dispatch-${variant}`;
  console.log(name);
  if (process.argv[2] === 'build') {
    execFileSync(process.execPath, ['scripts/check-fixture.mjs', name], { stdio: 'inherit' });
  } else {
    execFileSync(resolve('node_modules/.bin/playwright'), ['test', '-c', `.fixtures/${name}`], {
      stdio: 'inherit',
    });
  }
}
