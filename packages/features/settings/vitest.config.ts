import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

import { domTest } from '../../../vitest.shared.config';

export default defineConfig({
  plugins: [react()],
  test: domTest({ statements: 84, branches: 79, functions: 80, lines: 85 }),
});
