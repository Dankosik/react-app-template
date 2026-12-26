import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const name = process.argv[2];
if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) {
  throw new Error('Usage: node scripts/check-fixture.mjs <fixture-name>');
}

const cwd = `.fixtures/${name}`;
rmSync(cwd, { force: true, recursive: true });
const variant = name.slice('dispatch-'.length);
const control = /^dispatch-(readonly|edit|basic|locale|upload|download|stream|presence|diagnostics)$/.test(
  name,
);
const product = control ? 'dispatch' : name;
for (const path of ['index.html', 'src/main.tsx', 'src/product', 'tests']) {
  cpSync(`fixtures/${product}/${path}`, `${cwd}/${path}`, {
    recursive: true,
    filter: source => !control || !source.endsWith('.spec.ts'),
  });
}
// The controls supply their own actions, queue views and browser journeys.
if (control) {
  const actionControl = variant === 'readonly' || variant === 'edit';
  const entry = actionControl || variant === 'locale' ? 'basic' : variant;
  cpSync(`fixtures/dispatch-controls/${entry}.tsx`, `${cwd}/src/product/integrations.tsx`);
  if (variant !== 'locale') cpSync('fixtures/dispatch-english', cwd, { recursive: true });
  else cpSync('fixtures/dispatch-controls/basic-de.ts', `${cwd}/src/product/integrations-de.ts`);
  if (actionControl) cpSync(`fixtures/${name}`, cwd, { recursive: true });
  else {
    cpSync('fixtures/dispatch-controls/control.spec.ts', `${cwd}/tests/browser/control.spec.ts`);
    if (variant !== 'basic') {
      const spec = `tests/browser/${variant}.spec.ts`;
      cpSync(`fixtures/dispatch/${spec}`, `${cwd}/${spec}`);
    }
  }
}
for (const path of [
  'src/platform',
  'tests/platform',
  'tests/browser/delivery.spec.ts',
  'deploy/Caddyfile',
  'tsconfig.json',
  'playwright.config.ts',
  'vite.config.ts',
]) {
  cpSync(path, `${cwd}/${path}`, { recursive: true, force: false, errorOnExist: true });
}

for (const [command, ...args] of [
  ['tsc', '--noEmit'],
  ['vitest', 'run'],
  ['vite', 'build'],
]) {
  execFileSync(resolve('node_modules/.bin', command), args, { cwd, stdio: 'inherit' });
}
