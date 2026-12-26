import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';

function forbiddenImports(root: string) {
  const projectPath = (file: string) => relative(root, file).split(sep).join('/');
  const { config } = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
  // Inspect each platform file once, including barrels and modules unused by this product.
  const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, root, {
    allowJs: true,
    noResolve: true,
    noLib: true,
    types: [],
  });
  const platform = fileNames.filter(file => projectPath(file).startsWith('src/platform/'));
  const host = ts.createCompilerHost(options);
  const violations: string[] = [];
  host.resolveModuleNameLiterals = (imports, file) =>
    imports.map(({ text }) => {
      const [path = text] = text.split('?', 1);
      const name = path.startsWith('/') ? join(root, path) : path;
      const result = ts.resolveModuleName(name, file, options, host);
      const module = result.resolvedModule;
      if (module?.isExternalLibraryImport) return result;

      // Vite can load local CSS and asset URLs that have no TypeScript module.
      if (!module && !text.startsWith('.') && !text.startsWith('/')) return result;
      const source = projectPath(file);
      const target = projectPath(module?.resolvedFileName ?? resolve(dirname(file), name));
      const assembly = 'src/platform/assembly/';
      if (
        !target.startsWith('src/platform/') ||
        (target.startsWith(assembly) && !source.startsWith(assembly))
      ) {
        violations.push(`${source} -> ${target}`);
      }
      return result;
    });
  ts.createProgram(platform, options, host);
  return violations.sort();
}

test('platform imports stay inside the platform and only assembly can depend on assembly', () => {
  expect(forbiddenImports(process.cwd())).toEqual([]);
});

test('checks module targets through barrels, types and literal imports', () => {
  const root = mkdtempSync(join(tmpdir(), 'platform-imports-'));
  function write(path: string, content: string) {
    const file = join(root, 'src', path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  try {
    write('main.tsx', "import './platform/assembly'; import './product';");
    write(
      'product/index.ts',
      "import '../platform/read'; export const setting = 1; export type Options = {};",
    );
    write('platform/assembly/index.ts', "import 'react'; import '../read';");
    write('platform/read.ts', "import './barrel';");
    write('platform/barrel.tsx', "export const title = <div>it's ready</div>;");
    expect(forbiddenImports(root)).toEqual([]);

    write(
      'platform/barrel.tsx',
      "const title = <div>it's ready</div>; export * as config from '../product';",
    );
    write('platform/assembly/setup.ts', "import { setting } from '../../product'; import('../../main.js');");
    write('platform/nested/types.ts', "import type { Options } from '../../product/index.js';");
    write('platform/bridge.ts', "export * from './assembly'; import '/src/product/theme.css?inline';");
    expect(forbiddenImports(root)).toEqual([
      'src/platform/assembly/setup.ts -> src/main.tsx',
      'src/platform/assembly/setup.ts -> src/product/index.ts',
      'src/platform/barrel.tsx -> src/product/index.ts',
      'src/platform/bridge.ts -> src/platform/assembly/index.ts',
      'src/platform/bridge.ts -> src/product/theme.css',
      'src/platform/nested/types.ts -> src/product/index.ts',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
