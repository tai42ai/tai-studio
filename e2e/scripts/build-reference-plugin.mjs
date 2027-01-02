/**
 * Build the reference Studio plugin's front-end bundle and its `studio-manifest.json`.
 * Run as `pnpm --filter @tai42/e2e build:reference-plugin`; CI runs it before the
 * Playwright suites.
 */
import { resolve } from 'node:path';

import { buildStudioPlugin } from '@tai42/studio-sdk/plugin-build';

await buildStudioPlugin({
  root: resolve(import.meta.dirname, '../reference-plugin'),
  package: 'reference_plugin',
  contributions: {
    tool_panels: { studio_demo_echo: 'EchoPanel' },
    pages: ['demo'],
    settings_tabs: ['demo'],
    nav_entries: ['demo'],
    route_panels: ['synthetic'],
  },
});
