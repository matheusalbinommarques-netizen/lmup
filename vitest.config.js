import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Fatia da Serraria: a área Obras compila nos testes (o parâmetro `obras` de
  // scenes.ts cobre os dois casos); as ferramentas da prévia ficam desligadas e
  // são testadas passando `enabled` explicitamente.
  define: { __LMU_CAMP_LAYERS__: 'true', __LMU_PREVIEW_TOOLS__: 'false' },
  resolve: {
    alias: {
      $services: fileURLToPath(new URL('./src/services', import.meta.url)),
      $lib: fileURLToPath(new URL('./src/lib', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,ts}'],
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
  },
});
