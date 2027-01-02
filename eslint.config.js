import lint, { layers, TEST_GLOBS } from '@tai42/lint/eslint';

/**
 * The shared set, then what is this repository's own: its layers and the imports it restricts.
 *
 * The layers are an ALLOWLIST: every layer names the internal layers and the third-party
 * packages it may import, and anything not named is rejected.
 *
 *   - a feature package (`packages/features/*`) may import ONLY the SDK, the API
 *     client, and the packages in FEATURE_EXTERNAL — never another feature, never
 *     an unlisted third-party package;
 *   - the shell app (`apps/studio`) composes the features, the SDK, and the API
 *     client;
 *   - the SDK (`packages/studio-sdk`) imports only the API client internally;
 *   - the SDK's plugin build (`packages/studio-sdk/src/plugin-build`), which runs in Node,
 *     imports the SDK, the packages in SDK_BUILD_EXTERNAL and Node core; of the layers,
 *     only the end-to-end suites import it, so that no browser code holds it;
 *   - the API client (`packages/api-client`) imports nothing internal;
 *   - the test support (`packages/test-support`, helpers shared by tests) imports
 *     only the API client and the packages in TEST_SUPPORT_EXTERNAL, and a feature
 *     or the shell app reaches it from TEST code alone;
 *   - the end-to-end suites (`e2e`) import only the SDK, for the reference plugin's page
 *     and its build,
 *     the packages in E2E_EXTERNAL and Node core.
 *
 * The SDK's dependency on the API client must be TYPE-ONLY at runtime: the
 * `@typescript-eslint/no-restricted-imports` rule further below enforces that
 * half of the boundary, while the allowlist grants the SDK the API client layer.
 */
const root = import.meta.dirname;

/**
 * Layers, classified by source-file path. An import is classified by the path it
 * resolves to: a relative import and a workspace package (`@tai42/studio-sdk`,
 * `@tai42/feature-*`) alike land on the layer that holds the file. The `feature`
 * layer captures the feature directory name, so a feature importing a DIFFERENT
 * feature is rejected — no policy lets a feature reach the feature layer — while a
 * feature's own imports stay intra-element and are allowed automatically.
 */
const elements = [
  { type: 'app', pattern: 'apps/studio', partialMatch: false },
  // Before the SDK, whose folder holds it: the first match classifies a file.
  { type: 'sdk-build', pattern: 'packages/studio-sdk/src/plugin-build', partialMatch: false },
  { type: 'sdk', pattern: 'packages/studio-sdk', partialMatch: false },
  { type: 'api-client', pattern: 'packages/api-client', partialMatch: false },
  { type: 'test-support', pattern: 'packages/test-support', partialMatch: false },
  {
    type: 'feature',
    pattern: 'packages/features/*',
    partialMatch: false,
    capture: ['feature'],
  },
  { type: 'e2e', pattern: 'e2e', partialMatch: false },
];

// The allowlist grants whole layers: allowing the SDK allows every file in it,
// `@tai42/studio-sdk/testing` included. Subpath-level confinement (keeping the
// test-only `/testing` reset out of production code) is enforced by the
// `no-restricted-imports` block further below.

// Third-party packages each layer may import in production code.
// `@tai42/jq-studio` is a separately-published package (its own npm release, not a
// workspace-internal @tai42/* like the SDK/features), so it is an EXTERNAL — and
// every consumer of the visual jq editor imports it DIRECTLY. The app injects the
// design-system primitives and installs the shared worker; a feature renders
// `JqField`. It is deliberately absent from SDK_EXTERNAL: the SDK holds no runtime
// edge to jq (see SDK_TEST_EXTERNAL), and absent from FEATURE_EXTERNAL: the editor
// is granted per feature (JQ_EDITOR_FEATURES below), not to the feature layer at
// large.
const FEATURE_EXTERNAL = ['react', 'react-dom', '@tanstack/react-query', '@dnd-kit/core', 'uqr'];
const APP_EXTERNAL = ['react', 'react-dom', '@tanstack/*', 'zustand', '@tai42/jq-studio'];
const SDK_EXTERNAL = ['react', 'react-dom', '@radix-ui/*'];
const SDK_BUILD_EXTERNAL = ['vite', '@vitejs/plugin-react'];
const API_CLIENT_EXTERNAL = ['zod'];
// The test support is test code throughout: its helpers drive the query cache, the
// testing library the tests render with, and the test runner's hooks.
const TEST_SUPPORT_EXTERNAL = ['@tanstack/react-query', '@testing-library/*', 'vitest'];
const E2E_EXTERNAL = [
  '@playwright/test',
  '@tai42/e2e-playwright-target',
  '@axe-core/playwright',
  'react',
  'react-dom',
  '@tanstack/react-router',
];

// The features that render the visual jq editor, by captured feature name (the
// `feature` element's `*` segment). jq-studio is a multi-megabyte editor with a Web
// Worker and a wasm engine, so the grant is scoped to the features that actually
// author expressions — every other feature reaching for it is a boundary error, not
// a silently-allowed import.
const JQ_EDITOR_FEATURES = ['hooks', 'scheduling', 'settings'];

// Third-party packages allowed ONLY in test and test-support code, so production
// code cannot pull in a test runner or a mock server.
const FEATURE_TEST_EXTERNAL = ['vitest', '@testing-library/*'];
// `eslint` is for the test that lints fixtures of these layers.
const APP_TEST_EXTERNAL = ['vitest', '@testing-library/*', 'msw', 'eslint'];
// The SDK reaches `@tai42/jq-studio` in TEST code only: one contract test asserts
// the real `JqField` still satisfies the mirrored injection contract. Production
// SDK source naming it would re-emit the editor, its worker, and its wasm into
// every bundling consumer. `@tanstack/react-query` is test-only too: the SDK types the
// query client it is handed by shape, and one test drives that shape with the real one.
// `typescript` is test-only: the tab-stop reader reads the product's JSX through its compiler API.
const SDK_TEST_EXTERNAL = [
  'vitest',
  '@testing-library/*',
  '@tai42/jq-studio',
  '@tanstack/react-query',
  'typescript',
];
const API_CLIENT_TEST_EXTERNAL = ['vitest'];

/**
 * The layers of `types` may import the layers of `targets`.
 *
 * @param {string[]} types
 * @param {string[]} targets
 */
const mayImport = (types, targets) => ({
  from: { element: { type: types } },
  allow: { to: { element: { type: targets } } },
});

/**
 * The layer `type` may import the third-party packages of `source`.
 *
 * @param {string} type
 * @param {string[]} source
 */
const mayInstall = (type, source) => ({
  from: { element: { type } },
  allow: { to: { module: { origin: 'external', source } } },
});

/**
 * The layers of `types` may import Node core.
 *
 * @param {string[]} types
 */
const mayReachNode = (types) => ({
  from: { element: { type: types } },
  allow: { to: { module: { origin: 'core' } } },
});

const policies = [
  mayImport(['feature'], ['sdk', 'api-client']),
  mayInstall('feature', FEATURE_EXTERNAL),
  // The element's captured `feature` name selects the features that render the editor.
  {
    from: { element: { type: 'feature', captured: { feature: JQ_EDITOR_FEATURES } } },
    allow: { to: { module: { origin: 'external', source: ['@tai42/jq-studio'] } } },
  },
  mayImport(['app'], ['feature', 'sdk', 'api-client']),
  mayInstall('app', APP_EXTERNAL),
  mayImport(['sdk'], ['api-client']),
  mayInstall('sdk', SDK_EXTERNAL),
  mayImport(['sdk-build'], ['sdk']),
  mayInstall('sdk-build', SDK_BUILD_EXTERNAL),
  mayInstall('api-client', API_CLIENT_EXTERNAL),
  mayImport(['test-support'], ['api-client']),
  mayInstall('test-support', TEST_SUPPORT_EXTERNAL),
  mayImport(['e2e'], ['sdk', 'sdk-build']),
  mayInstall('e2e', E2E_EXTERNAL),
  mayReachNode(['e2e', 'sdk-build']),
];

const testPolicies = [
  mayInstall('feature', FEATURE_TEST_EXTERNAL),
  mayInstall('app', APP_TEST_EXTERNAL),
  mayInstall('sdk', SDK_TEST_EXTERNAL),
  mayInstall('sdk-build', ['vitest']),
  mayInstall('api-client', API_CLIENT_TEST_EXTERNAL),
  // Production source that imports the test support is rejected, so a test helper never
  // reaches a built package.
  mayImport(['feature', 'app'], ['test-support']),
  // Node core (`node:fs` and friends) in the SDK, the shell app and the API client
  // is a TEST-ONLY capability. The design-system source and manifest scanners READ
  // the monorepo's own files from disk rather than importing an architectural
  // layer, so their tests need it, and the API client's fixture tests read fixture
  // trees the same way; production library code must not reach it — the API client
  // ships to browsers, where a `node:` import breaks every consumer at bundle time.
  mayReachNode(['sdk', 'app', 'api-client']),
];

/** @type {import('eslint').Linter.Config[]} */
const config = [
  ...lint(root),
  {
    basePath: root,
    ignores: [
      '**/playwright-report/**',
      '**/test-results/**',
      // The reference plugin's COMPILED bundle (a build artifact shipped inside
      // the Python package, emitted by build:reference-plugin).
      'e2e/reference-plugin/src/reference_plugin/studio/**',
      // The api-client modules GENERATED from the vendored platform artifacts (emitted by
      // the api-client's schema:generate); the freshness gate is their tie.
      'packages/api-client/src/generated/**',
    ],
  },
  ...layers(root, elements, [], policies, testPolicies),
  // The SDK is the leaf: it imports nothing WORKSPACE-INTERNAL at runtime.
  // Type-only imports are allowed (erased at build) so the hooks can be typed by
  // @tai42/api-client's `ApiClient`/`Interaction` without a runtime coupling that
  // would break the shared-singleton boundary. `@tai42/jq-studio` is excluded from
  // the group below because it is a SEPARATELY-PUBLISHED third-party package (its
  // own npm release, not part of this monorepo's graph — like `@radix-ui/*`); the
  // boundaries allowlist above is what actually confines it to SDK test code.
  {
    basePath: root,
    files: ['packages/studio-sdk/src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@tai42/*', '!@tai42/jq-studio'],
              allowTypeImports: true,
              message:
                'The SDK is the leaf package and must not import any workspace-internal @tai42/* package at runtime (type-only imports are allowed). The separately-published @tai42/jq-studio is not workspace-internal; it is confined to SDK test code by the boundaries allowlist.',
            },
          ],
        },
      ],
    },
  },
  // Production confinement of the test-only registry reset. The boundaries
  // allowlist grants the whole SDK layer, so `@tai42/studio-sdk/testing` (which
  // exposes `__resetContributions`) would otherwise be importable by any
  // production app/feature/SDK source allowed the SDK.
  {
    basePath: root,
    files: [
      'apps/studio/**/*.{ts,tsx}',
      'packages/features/*/src/**/*.{ts,tsx}',
      'packages/studio-sdk/src/**/*.{ts,tsx}',
    ],
    ignores: TEST_GLOBS,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@tai42/studio-sdk/testing'],
              message:
                'The test-only registry reset (@tai42/studio-sdk/testing) must never be imported by production code — it is for tests only.',
            },
          ],
        },
      ],
    },
  },
  // Plugin-author trust boundary (dev-time). A Studio plugin's front-end source
  // may import ONLY `@tai42/studio-sdk` (the plugin surface). The host registry API
  // (`@tai42/studio-sdk/host`) and the test-only reset (`@tai42/studio-sdk/testing`)
  // are host/test surfaces a plugin must never reach; forbid them here so the
  // reference plugin models the rule the plugin template ships (the ingest-time
  // check in the skeleton is the real enforcement — this catches it at author time).
  {
    basePath: root,
    files: ['e2e/reference-plugin/studio-src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@tai42/studio-sdk/host',
                '@tai42/studio-sdk/plugin-build',
                '@tai42/studio-sdk/testing',
              ],
              message:
                'A Studio plugin must import only @tai42/studio-sdk (the plugin surface); the host registry API (/host), the build (/plugin-build) and the test-only reset (/testing) are off-limits.',
            },
          ],
        },
      ],
    },
  },
  // The OAuth relay scripts: classic browser scripts shipped verbatim from `public/`.
  {
    basePath: root,
    files: ['apps/studio/public/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { atob: 'readonly', document: 'readonly', window: 'readonly' },
    },
  },
];

export default config;
