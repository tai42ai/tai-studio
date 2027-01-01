import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

import { domTest } from '../../vitest.shared.config';

export default defineConfig({
  plugins: [react()],
  test: domTest({ statements: 91, branches: 83, functions: 92, lines: 93 }),
});
