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
      writeBundle(_, bundle) {
        // Include lazy chunks in the checks without publishing source paths in dist.
        const checks = join(this.environment.config.root, '.checks');
        const modules = Object.values(bundle).flatMap(file =>
          file.type === 'chunk' ? [file.fileName, ...file.moduleIds] : [],
        );
        mkdirSync(checks, { recursive: true });
        writeFileSync(join(checks, 'modules.txt'), modules.join('\n').replaceAll('\0', ''));
      },
    },
  ],
  test: { include: ['tests/**/*.test.ts'] },
});
