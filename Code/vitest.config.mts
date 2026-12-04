/**
 * Vitest configuration: resolves the `@/` alias exactly like Next.js does, so
 * engine tests import modules with the same paths as the application code.
 */
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
