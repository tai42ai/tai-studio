import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

import { domTest } from '../../../vitest.shared.config';

export default defineConfig({
  plugins: [react()],
  test: domTest({ statements: 98, branches: 91, functions: 73, lines: 98 }),
});
