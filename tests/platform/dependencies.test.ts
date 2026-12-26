import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';

function forbiddenImports(root: string) {
  const projectPath = (file: string) => relative(root, file).split(sep).join('/');
  const { config, error } = ts.readConfigFile(join(root, 'tsconfig.browser.json'), ts.sys.readFile);
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  // Inspect each browser file once, including barrels and modules unused by this product.
  const { fileNames, options, errors } = ts.parseJsonConfigFileContent(config, ts.sys, root, {
    allowJs: true,
    noResolve: true,
    noLib: true,
    types: [],
  });
  if (errors[0]) throw new Error(ts.flattenDiagnosticMessageText(errors[0].messageText, '\n'));
  const platform = 'src/platform/';
  const assembly = 'src/platform/assembly/';
  if (!fileNames.some(file => projectPath(file).startsWith(platform))) {
    throw new Error('tsconfig.browser.json selected no files in src/platform/');
  }
  const host = ts.createCompilerHost(options);
  const violations: string[] = [];
  host.resolveModuleNameLiterals = (imports, file) =>
    imports.map(({ text }) => {
      const [path = text] = text.split('?', 1);
      const name = path.startsWith('/') ? join(root, path) : path;
      const result = ts.resolveModuleName(name, file, options, host);
      const module = result.resolvedModule;
      const source = projectPath(file);
      if (module?.isExternalLibraryImport) return result;

      if (!module && !text.startsWith('.') && !text.startsWith('/')) {
        // Biome skips type-only imports and does not lint the assembled copy.
        if (isBuiltin(name)) violations.push(`${source} -> ${name}`);
        return result;
      }

      // Vite can load local CSS and asset URLs that have no TypeScript module.
      const target = projectPath(module?.resolvedFileName ?? resolve(dirname(file), name));
      const fromPlatform = source.startsWith(platform);
      if (
        target.startsWith('tests/') ||
        (fromPlatform && !target.startsWith(platform)) ||
        (fromPlatform && !source.startsWith(assembly) && target.startsWith(assembly))
      ) {
        violations.push(`${source} -> ${target}`);
      }
      return result;
    });
  ts.createProgram(fileNames, options, host);
  return violations.sort();
}

test('browser imports respect platform and test boundaries', () => {
  expect(forbiddenImports(process.cwd())).toEqual([]);
});

test('requires a valid browser project that selects platform files', () => {
  const root = mkdtempSync(join(tmpdir(), 'browser-project-'));
  try {
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'src/main.ts'), 'export {};');
    expect(() => forbiddenImports(root)).toThrow('tsconfig.browser.json');
    copyFileSync('tsconfig.browser.json', join(root, 'tsconfig.browser.json'));
    expect(() => forbiddenImports(root)).toThrow('tsconfig.json');
    copyFileSync('tsconfig.json', join(root, 'tsconfig.json'));
    expect(() => forbiddenImports(root)).toThrow('src/platform/');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('checks module targets through barrels, types and literal imports', () => {
  const root = mkdtempSync(join(tmpdir(), 'platform-imports-'));
  function write(path: string, content: string) {
    const file = join(root, 'src', path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  try {
    copyFileSync('tsconfig.browser.json', join(root, 'tsconfig.browser.json'));
    copyFileSync('tsconfig.json', join(root, 'tsconfig.json'));
    mkdirSync(join(root, 'tests'));
    writeFileSync(join(root, 'tests/service.ts'), "import 'node:fs'; export type Server = {};");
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
    write('main.tsx', "import('../tests/service.js');");
    write('platform/unused.js', "export * from '../../tests/service';");
    write('product/test.ts', "import type { Server } from '../../tests/service';");
    write('product/node.d.ts', "import type { Stats } from 'fs'; export type { Dir } from 'node:fs';");
    expect(forbiddenImports(root)).toEqual([
      'src/main.tsx -> tests/service.ts',
      'src/platform/assembly/setup.ts -> src/main.tsx',
      'src/platform/assembly/setup.ts -> src/product/index.ts',
      'src/platform/barrel.tsx -> src/product/index.ts',
      'src/platform/bridge.ts -> src/platform/assembly/index.ts',
      'src/platform/bridge.ts -> src/product/theme.css',
      'src/platform/nested/types.ts -> src/product/index.ts',
      'src/platform/unused.js -> tests/service.ts',
      'src/product/node.d.ts -> fs',
      'src/product/node.d.ts -> node:fs',
      'src/product/test.ts -> tests/service.ts',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
