import { defineConfig } from 'vitest/config';

import { nodeTest } from '../../vitest.shared.config';

export default defineConfig({
  test: nodeTest({ statements: 98, branches: 85, functions: 98, lines: 98 }),
});
