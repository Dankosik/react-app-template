import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'record-built-modules',
      generateBundle(_, bundle) {
        // Include lazy chunks in the checks without publishing source paths in dist.
        const checks = join(this.environment.config.root, '.checks');
        const modules: string[] = [];
        for (const file of Object.values(bundle)) {
          if (file.type !== 'chunk') continue;
          modules.push(file.fileName);
          for (const id of file.moduleIds) {
            const path = id.replaceAll('\\', '/');
            if (/\/node_modules\/zod\/(v4\/classic|v3)\//.test(path)) {
              this.error(`${file.fileName} includes classic Zod (${path}). Use zod/mini in browser code.`);
            }
            modules.push(path);
          }
        }
        mkdirSync(checks, { recursive: true });
        writeFileSync(join(checks, 'modules.txt'), modules.join('\n').replaceAll('\0', ''));
      },
    },
  ],
  test: { include: ['tests/**/*.test.ts'] },
});
