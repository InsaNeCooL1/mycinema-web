import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.js'],
    include: ['tests/**/*.test.js'],
    
    exclude: ['tests/worker-imdb.test.js', 'node_modules/**'],
    restoreMocks: true,
  },
});
