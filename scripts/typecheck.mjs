import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export const projects = ['tsconfig.browser.json', 'tsconfig.json'];

export function typecheck(cwd) {
  const declarations = process.env.TYPECHECK_FULL === '1' ? ['--skipLibCheck', 'false'] : [];
  for (const project of projects) {
    execFileSync(resolve('node_modules/.bin/tsc'), ['--project', project, ...declarations], {
      cwd,
      stdio: 'inherit',
    });
  }
}

if (import.meta.main) typecheck(process.argv[2] ?? '.');
