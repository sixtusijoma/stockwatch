import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'istanbul',
      include: ['src/**/*.{ts,tsx}'],
      all: true,
      reporter: ['text', 'json'],
      reportsDirectory: 'coverage/unit',
    },
  },
});
