import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

import { domTest } from '../../../vitest.shared.config';

export default defineConfig({
  plugins: [react()],
  test: domTest({ statements: 97, branches: 93, functions: 91, lines: 97 }),
});
