import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { projects, typecheck } from './typecheck.mjs';

const dispatchControls = [
  'dispatch-readonly',
  'dispatch-edit',
  'dispatch-basic',
  'dispatch-locale',
  'dispatch-upload',
  'dispatch-download',
  'dispatch-stream',
  'dispatch-presence',
  'dispatch-diagnostics',
];
const registered = ['minimal', 'rooms', 'dispatch', ...dispatchControls];
const shared = [
  'src/platform',
  'tests/platform',
  'tests/browser/delivery.spec.ts',
  'deploy/Caddyfile',
  ...projects,
  'playwright.config.ts',
  'vite.config.ts',
];

const [phase, selected] = process.argv.slice(2);
const all = selected === '--all' && phase !== 'verify';
if (!['build', 'test', 'verify'].includes(phase) || (!all && !/^[a-z][a-z0-9-]*$/.test(selected ?? ''))) {
  throw new Error('Usage: node scripts/check-fixture.mjs <build|test|verify> <fixture-name>');
}

for (const name of all ? registered : [selected]) {
  console.log(phase, name);
  const cwd = `.fixtures/${name}`;
  if (phase !== 'test') build(name, cwd);
  if (phase !== 'build') {
    execFileSync(resolve('node_modules/.bin/playwright'), ['test', '-c', cwd], { stdio: 'inherit' });
  }
}

function build(name, cwd) {
  const control = dispatchControls.includes(name);
  const product = control ? 'dispatch' : name;
  const overlays = control ? dispatchOverlays(name) : [];
  if (phase === 'verify') {
    const sources = [
      ...shared,
      'scripts',
      'package.json',
      `fixtures/${product}`,
      ...overlays.map(([source]) => source),
    ];
    execFileSync('pnpm', ['lint', ...sources], { stdio: 'inherit' });
    if (product === 'dispatch') execFileSync('pnpm', ['check:dispatch'], { stdio: 'inherit' });
  }

  rmSync(cwd, { force: true, recursive: true });
  for (const path of ['index.html', 'src/main.tsx', 'src/product', 'tests']) {
    cpSync(`fixtures/${product}/${path}`, `${cwd}/${path}`, {
      recursive: true,
      filter: source => !control || !source.endsWith('.spec.ts'),
    });
  }
  for (const [source, path] of overlays) {
    cpSync(source, `${cwd}/${path}`, { recursive: true });
  }
  for (const path of shared) {
    cpSync(path, `${cwd}/${path}`, { recursive: true, force: false, errorOnExist: true });
  }

  typecheck(cwd);
  for (const [command, ...args] of [
    ['vitest', 'run'],
    ['vite', 'build'],
  ]) {
    execFileSync(resolve('node_modules/.bin', command), args, { cwd, stdio: 'inherit' });
  }

  if (name === 'dispatch') buildReleaseB(cwd);
}

// Lint and copy the same overlays, in order, from tracked inputs.
function dispatchOverlays(name) {
  const variant = name.slice('dispatch-'.length);
  const actionControl = variant === 'readonly' || variant === 'edit';
  const entry = actionControl || variant === 'locale' ? 'basic' : variant;
  const overlays = [[`fixtures/dispatch-controls/${entry}.tsx`, 'src/product/integrations.tsx']];
  if (variant === 'locale')
    overlays.push(['fixtures/dispatch-controls/basic-de.ts', 'src/product/integrations-de.ts']);
  else overlays.push(['fixtures/dispatch-english', '.']);
  if (actionControl) overlays.push([`fixtures/${name}`, '.']);
  else {
    overlays.push(['fixtures/dispatch-controls/control.spec.ts', 'tests/browser/control.spec.ts']);
    if (variant !== 'basic') {
      const spec = `tests/browser/${variant}.spec.ts`;
      overlays.push([`fixtures/dispatch/${spec}`, spec]);
    }
  }
  return overlays;
}

// Keep A and its module inventory intact. B changes the deferred screen and document only.
function buildReleaseB(cwd) {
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
