import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Kept apart from `npm test`: it calls the real LLM, costs money and its results may vary.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['eval/**/*.eval.ts'],
    testTimeout: 120_000,
  },
});
