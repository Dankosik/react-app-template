import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { projects, typecheck } from './typecheck.mjs';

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
  ...projects,
  'playwright.config.ts',
  'vite.config.ts',
]) {
  cpSync(path, `${cwd}/${path}`, { recursive: true, force: false, errorOnExist: true });
}

typecheck(cwd);
for (const [command, ...args] of [
  ['vitest', 'run'],
  ['vite', 'build'],
]) {
  execFileSync(resolve('node_modules/.bin', command), args, { cwd, stdio: 'inherit' });
}

// Keep A and its module inventory intact. B changes the deferred screen and document only.
if (name === 'dispatch') {
  const next = `${cwd}/.checks/release-b`;
  for (const path of ['src', 'index.html', ...projects, 'vite.config.ts']) {
    cpSync(`${cwd}/${path}`, `${next}/${path}`, { recursive: true });
  }
  for (const [file, before, after] of [
    ['index.html', 'Dispatch</title>', 'Dispatch (B)</title>'],
    ['src/product/queue.tsx', "{t('Pending orders')}</h1>", "{t('Pending orders')} (B)</h1>"],
  ]) {
    const path = `${next}/${file}`;
    const text = readFileSync(path, 'utf8');
    if (text.split(before).length !== 2) throw new Error(`Expected one release marker in ${file}`);
    writeFileSync(path, text.replace(before, after));
  }
  typecheck(next);
  execFileSync(resolve('node_modules/.bin/vite'), ['build'], { cwd: next, stdio: 'inherit' });
}
