import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { ESLint, type Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * Lint-rule FIXTURE test for the architectural import boundary.
 *
 * Each case is a text at a path of the repository, linted under eslint.config.js as ESLint
 * applies it there, so the layers, their policies, the test globs and the wiring of the
 * rule are proven together: the config rejects a deliberate cross-feature import and a
 * deliberate arbitrary-external import, and allows what each layer needs.
 *
 * The sensitivity case relaxes the rule to `default: allow` and asserts the same
 * imports then pass, proving the assertions depend on the rule being strict.
 */

const ROOT = resolve(import.meta.dirname, '../../../..');

const BOUNDARY = 'boundaries/dependencies';
const RESTRICTED = 'no-restricted-imports';
const TYPED_RESTRICTED = '@typescript-eslint/no-restricted-imports';

// Virtual paths, one per layer the rules distinguish. No file is ever written to
// disk — `lintText` lints the provided source, and boundaries classifies it by
// path. The `.test.ts` variants are the paths the test globs select, which is what
// decides whether the test-only half of the allowlist applies.
const featureHooksFile = 'packages/features/hooks/src/__boundary_fixture__.ts';
const featureHooksTestFile = 'packages/features/hooks/src/__boundary_fixture__.test.ts';
const featureToolsFile = 'packages/features/tools/src/__boundary_fixture__.ts';
const featureToolsTestFile = 'packages/features/tools/src/__boundary_fixture__.test.ts';
const sdkFile = 'packages/studio-sdk/src/components/__boundary_fixture__.ts';
const sdkTestFile = 'packages/studio-sdk/src/components/__boundary_fixture__.test.ts';
const sdkBuildFile = 'packages/studio-sdk/src/plugin-build/__boundary_fixture__.ts';
const appFile = 'apps/studio/src/app/__boundary_fixture__.ts';
const appTestFile = 'apps/studio/src/app/__boundary_fixture__.test.ts';
const apiClientFile = 'packages/api-client/src/__boundary_fixture__.ts';
const apiClientTestFile = 'packages/api-client/src/__boundary_fixture__.test.ts';
const testSupportFile = 'packages/test-support/src/__boundary_fixture__.ts';
const referencePluginFile = 'e2e/reference-plugin/studio-src/__boundary_fixture__.ts';
const e2eScriptFile = 'e2e/__boundary_fixture__.ts';
const thisFile = 'apps/studio/src/app/eslint-boundaries.test.ts';

/**
 * Lints `code` at `file` under the applied config with `ruleId` alone running, and returns
 * its messages; `entry` is laid over the config's own. No TypeScript program holds a virtual
 * path, so the config's is left out. A message of another origin, such as a fixture ESLint
 * cannot parse, is an error.
 */
async function ruleErrors(
  ruleId: string,
  file: string,
  code: string,
  entry?: Linter.RuleEntry,
): Promise<string[]> {
  const eslint = new ESLint({
    cwd: ROOT,
    overrideConfigFile: join(ROOT, 'eslint.config.js'),
    overrideConfig: [
      { languageOptions: { parserOptions: { projectService: false } } },
      ...(entry === undefined ? [] : [{ rules: { [ruleId]: entry } }]),
    ],
    ruleFilter: (rule) => rule.ruleId === ruleId,
  });
  const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) });
  if (result === undefined) throw new Error('ESLint returned no result for the fixture');
  const other = result.messages.find((m) => m.ruleId !== ruleId);
  if (other !== undefined) throw new Error(`ESLint could not lint the fixture: ${other.message}`);
  return result.messages.map((m) => m.message);
}

/** Lints `code` at `file` and returns the boundary violations. */
function boundaryErrors(file: string, code: string, entry?: Linter.RuleEntry): Promise<string[]> {
  return ruleErrors(BOUNDARY, file, code, entry);
}

describe('eslint-plugin-boundaries allowlist', () => {
  it('rejects a cross-feature import from within a feature', async () => {
    const errors = await boundaryErrors(featureHooksFile, "import '@tai42/feature-tools';\n");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('to elements of type "feature"');
    expect(errors[0]).toContain('feature="tools"');
  });

  it('rejects an arbitrary third-party import the allowlist does not name', async () => {
    const errors = await boundaryErrors(featureHooksFile, "import 'zustand';\n");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('zustand');
  });

  it('permits the packages a feature is allowed to import', async () => {
    const errors = await boundaryErrors(
      featureHooksFile,
      "import '@tai42/studio-sdk';\nimport '@tai42/api-client';\nimport 'react';\nimport '@tanstack/react-query';\n",
    );
    expect(errors).toHaveLength(0);
  });

  it('is sensitive to the rule: a relaxed rule stops reporting the same imports', async () => {
    // If the rule is gutted (default `allow`), the illegal imports no longer report.
    const relaxedRule: Linter.RuleEntry = ['error', { default: 'allow', policies: [] }];
    const errors = await boundaryErrors(
      featureHooksFile,
      "import '@tai42/feature-tools';\nimport 'zustand';\n",
      relaxedRule,
    );
    expect(errors).toHaveLength(0);
  });

  it('governs this file, which may import the linter and the test runner', async () => {
    const errors = await boundaryErrors(
      thisFile,
      "import 'eslint';\nimport 'vitest';\nimport 'jsdom';\n",
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('jsdom');
  });

  it('withholds the linter from app production source', async () => {
    const errors = await boundaryErrors(appFile, "import 'eslint';\n");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('eslint');
  });
});

/**
 * Imports that resolve to a file on disk.
 *
 * A workspace package and a relative path into another layer both resolve to a
 * real source path, so the rule judges them by the element they land in; a
 * third-party package installed in the importing package's own `node_modules`
 * resolves too, and is still held to the layer's allowlist.
 */
describe('resolved imports', () => {
  // No policy at all: every dependency the rule evaluates is reported.
  const noPolicyRule: Linter.RuleEntry = ['error', { default: 'disallow', policies: [] }];

  it('withholds an installed test runner from feature production source', async () => {
    const errors = await boundaryErrors(featureHooksFile, "import 'vitest';\nimport 'jsdom';\n");
    expect(errors).toEqual([
      expect.stringContaining('"vitest"'),
      expect.stringContaining('"jsdom"'),
    ]);
  });

  it('classifies a workspace package as the element it belongs to', async () => {
    const errors = await boundaryErrors(
      featureHooksFile,
      "import '@tai42/studio-sdk';\n",
      noPolicyRule,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('to elements of type "sdk"');
  });

  it('rejects a relative import into another feature', async () => {
    const errors = await boundaryErrors(featureHooksFile, "import '../../tools/src/index';\n");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('to elements of type "feature"');
    expect(errors[0]).toContain('feature="tools"');
  });

  it('rejects a relative import from the SDK into a feature', async () => {
    const errors = await boundaryErrors(sdkFile, "import '../../../features/hooks/src/index';\n");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('to elements of type "feature"');
  });

  it('permits a relative import into a layer the feature may use', async () => {
    const code = "import '../../../studio-sdk/src/index';\n";
    expect(await boundaryErrors(featureHooksFile, code)).toEqual([]);
    // The same import is evaluated, not skipped: with no policy it is reported.
    expect(await boundaryErrors(featureHooksFile, code, noPolicyRule)).toHaveLength(1);
  });

  it('resolves every workspace feature package to its source, never its build output', async () => {
    // The feature packages on disk, by package name. A package resolved through its
    // `node_modules` symlink to `dist/` instead of a tsconfig path to `src/` fails to
    // resolve on a tree that has not been built, and is then judged as an unlisted
    // third-party package.
    const manifests = import.meta.glob<{ name: string }>(
      '../../../../packages/features/*/package.json',
      { eager: true, import: 'default' },
    );
    const featurePackages = Object.values(manifests).map((manifest) => manifest.name);
    expect(featurePackages.length).toBeGreaterThan(0);
    const sourceOnlyRule: Linter.RuleEntry = [
      'error',
      {
        default: 'disallow',
        policies: [
          {
            from: { element: { type: 'app' } },
            allow: { to: { element: { type: 'feature', fileInternalPath: 'src/**' } } },
          },
        ],
      },
    ];
    const code = featurePackages.map((name) => `import '${name}';\n`).join('');
    expect(await boundaryErrors(appFile, code, sourceOnlyRule)).toEqual([]);
  });
});

/**
 * The Node-core grant.
 *
 * The design-system and manifest gate tests READ the monorepo's own files from
 * disk, so they need `node:fs` and friends that the layer allowlist withholds
 * from library code. That grant is scoped by LAYER (`sdk`, `app`, `api-client`) and
 * by the test globs, so it reaches a new scanner test the moment it is written and
 * reaches nothing else.
 *
 * These cases pin all four edges, because the obvious alternative — a block naming
 * each scanner file and setting `boundaries/dependencies` to `off` — silently
 * removes the WHOLE allowlist from every file it names, and goes stale besides.
 */
describe('Node core in the read-from-disk gate tests', () => {
  it.each([
    ['the SDK', sdkTestFile],
    ['the shell app', appTestFile],
    ['the API client', apiClientTestFile],
  ])('permits Node core in a %s test', async (_layer, file) => {
    const errors = await boundaryErrors(
      file,
      "import 'node:fs';\nimport 'node:path';\nimport 'node:url';\n",
    );
    expect(errors).toEqual([]);
  });

  it('keeps the rest of the allowlist ON in those same tests', async () => {
    // The whole point: a per-file `off` exemption buys Node core by switching the
    // architectural boundary off entirely, which would let an SDK gate test import
    // any package at all. Scoping to `origin: core` leaves everything else denied.
    const errors = await boundaryErrors(
      sdkTestFile,
      "import 'zustand';\nimport '@dnd-kit/core';\n",
    );
    expect(errors.join('\n')).toContain('zustand');
    expect(errors).toHaveLength(2);
  });

  it('withholds Node core from SDK production source', async () => {
    // The grant rides on the test globs; production library code never gets it.
    const errors = await boundaryErrors(sdkFile, "import 'node:fs';\n");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('node:fs');
  });

  it('withholds Node core from api-client production source', async () => {
    // api-client is a published BROWSER library, so a `node:` import in its
    // production source breaks every consumer at bundle time.
    const errors = await boundaryErrors(apiClientFile, "import 'node:fs';\n");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('node:fs');
  });

  it('withholds Node core from a feature test', async () => {
    // Scoped by layer: a feature renders, it does not read the repository.
    const errors = await boundaryErrors(featureHooksTestFile, "import 'node:fs';\n");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('node:fs');
  });

  it('leaves no block that switches the whole boundary off', async () => {
    const { default: blocks } = (await import(
      pathToFileURL(join(ROOT, 'eslint.config.js')).href
    )) as { readonly default: readonly Linter.Config[] };
    const severities = blocks.flatMap((block) => {
      const entry = block.rules?.[BOUNDARY];
      return entry === undefined ? [] : [Array.isArray(entry) ? entry[0] : entry];
    });
    expect(severities).not.toHaveLength(0);
    expect(severities.filter((severity) => severity !== 'error')).toEqual([]);
  });
});

/**
 * Confinement of the standalone visual jq editor (`@tai42/jq-studio`).
 *
 * The editor is a multi-megabyte package with a Web Worker and a wasm engine, and
 * the SDK deliberately holds NO edge to it: the barrel re-exports none of it, so a
 * consumer that imports the SDK for a Button ships no jq. Only the host app, the
 * features that actually author expressions, and the SDK's contract TEST (which
 * checks the real `JqField` still satisfies the mirrored injection contract) may
 * name it. These cases pin every edge of that grant, in both directions.
 */
describe('@tai42/jq-studio confinement', () => {
  const importJq = "import '@tai42/jq-studio';\n";

  it('withholds the editor from SDK production source', async () => {
    // A production SDK module naming the editor re-emits it, its worker, and its
    // wasm into every bundling consumer — the regression the whole split prevents.
    const errors = await boundaryErrors(sdkFile, importJq);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('@tai42/jq-studio');
  });

  it('permits the editor in an SDK test (the injection-contract test)', async () => {
    expect(await boundaryErrors(sdkTestFile, importJq)).toEqual([]);
  });

  it('permits the editor in the features that render it', async () => {
    expect(await boundaryErrors(featureHooksFile, importJq)).toEqual([]);
  });

  it('withholds the editor from a feature that does not render it', async () => {
    // The grant is scoped by captured feature name, not handed to the feature layer:
    // an unrelated feature reaching for the editor is a boundary error.
    const errors = await boundaryErrors(featureToolsFile, importJq);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('@tai42/jq-studio');
  });

  it('withholds the editor from a non-rendering feature in TESTS too', async () => {
    expect(await boundaryErrors(featureToolsTestFile, importJq)).toHaveLength(1);
  });

  it('permits the editor in the shell app, which injects the primitives and worker', async () => {
    expect(await boundaryErrors(appFile, importJq)).toEqual([]);
  });
});

/**
 * The SDK's plugin build (`@tai42/studio-sdk/plugin-build`) runs in Node: browser code that
 * imported it would hold Vite and Node modules.
 */
describe('@tai42/studio-sdk/plugin-build confinement', () => {
  it.each([
    ['another SDK module', sdkFile, "import '../plugin-build/index';\n"],
    ['the shell app', appFile, "import '@tai42/studio-sdk/plugin-build';\n"],
    ['a feature', featureHooksFile, "import '@tai42/studio-sdk/plugin-build';\n"],
  ])('withholds the build from %s', async (_layer, file, code) => {
    const errors = await boundaryErrors(file, code);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('to elements of type "sdk-build"');
  });

  it('permits the build in an end-to-end script', async () => {
    const code = "import '@tai42/studio-sdk/plugin-build';\n";
    expect(await boundaryErrors(e2eScriptFile, code)).toEqual([]);
  });

  it('permits the build its tools, Node core and the plugin contract', async () => {
    const code =
      "import 'vite';\nimport '@vitejs/plugin-react';\nimport 'node:fs';\nimport '../plugin/contract';\n";
    expect(await boundaryErrors(sdkBuildFile, code)).toEqual([]);
  });
});

/**
 * The test support (`@tai42/test-support`): helpers shared by the features' and the shell
 * app's tests, never built. A feature or the app reaches it from test code alone, so a test
 * helper never lands in a built package; the package itself reaches only the API client and
 * its own externals, the test runner among them.
 */
describe('@tai42/test-support confinement', () => {
  const importTestSupport = "import '@tai42/test-support';\n";

  it('permits the test support in a feature test', async () => {
    expect(await boundaryErrors(featureHooksTestFile, importTestSupport)).toEqual([]);
  });

  it('withholds the test support from feature production source', async () => {
    const errors = await boundaryErrors(featureHooksFile, importTestSupport);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('to elements of type "test-support"');
  });

  it('permits the test support in an app test', async () => {
    expect(await boundaryErrors(appTestFile, importTestSupport)).toEqual([]);
  });

  it('withholds the test support from app production source', async () => {
    const errors = await boundaryErrors(appFile, importTestSupport);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('to elements of type "test-support"');
  });

  it('lets the test support import the API client and nothing else internal', async () => {
    expect(await boundaryErrors(testSupportFile, "import '@tai42/api-client';\n")).toEqual([]);
    const refused = await boundaryErrors(testSupportFile, "import '@tai42/studio-sdk';\n");
    expect(refused).toHaveLength(1);
    expect(refused[0]).toContain('to elements of type "sdk"');
  });

  it('lets the test support import the query cache, the testing library and vitest, and no other runner or external', async () => {
    const allowed = await boundaryErrors(
      testSupportFile,
      "import '@tanstack/react-query';\nimport '@testing-library/react';\nimport 'vitest';\n",
    );
    expect(allowed).toEqual([]);
    const otherRunner = await boundaryErrors(testSupportFile, "import '@jest/globals';\n");
    expect(otherRunner).toHaveLength(1);
    expect(otherRunner[0]).toContain('@jest/globals');
    const refused = await boundaryErrors(testSupportFile, "import 'zustand';\n");
    expect(refused).toHaveLength(1);
    expect(refused[0]).toContain('zustand');
  });
});

/**
 * The `no-restricted-imports` blocks. The boundaries allowlist grants whole layers; confining
 * a subpath like `@tai42/studio-sdk/testing`, and the SDK to type-only imports, is theirs.
 */
describe('no-restricted-imports subpath confinement', () => {
  it.each([
    '@tai42/studio-sdk/host',
    '@tai42/studio-sdk/plugin-build',
    '@tai42/studio-sdk/testing',
  ])(
    'confines the reference plugin to @tai42/studio-sdk: forbids %s in its studio-src',
    async (subpath) => {
      // The plugin-author trust boundary: a plugin reaches neither the host registry nor
      // the test-only reset.
      const errors = await ruleErrors(
        RESTRICTED,
        referencePluginFile,
        `import '@tai42/studio-sdk';\nimport '${subpath}';\n`,
      );
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain(subpath);
    },
  );

  it.each([
    ['the shell app', appFile, appTestFile],
    ['a feature', featureHooksFile, featureHooksTestFile],
    ['the SDK', sdkFile, sdkTestFile],
  ])(
    'forbids the test-only @tai42/studio-sdk/testing reset in production source of %s, not in its tests',
    async (_layer, file, testFile) => {
      // Production code importing `__resetContributions` could wipe the live registry.
      const code = "import '@tai42/studio-sdk/testing';\n";
      const errors = await ruleErrors(RESTRICTED, file, code);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain('@tai42/studio-sdk/testing');
      expect(await ruleErrors(RESTRICTED, testFile, code)).toEqual([]);
    },
  );

  it('confines the SDK to a leaf: forbids importing any internal @tai42/* package at runtime', async () => {
    // A runtime dependency on another internal package would break the shared-singleton
    // boundary; a type-only import is erased at build.
    const errors = await ruleErrors(
      TYPED_RESTRICTED,
      sdkFile,
      "import '@tai42/api-client';\nimport '@tai42/feature-tools';\n",
    );
    expect(errors).toEqual([
      expect.stringContaining('@tai42/api-client'),
      expect.stringContaining('@tai42/feature-tools'),
    ]);
    const typeOnly = "import type { ApiClient } from '@tai42/api-client';\n";
    expect(await ruleErrors(TYPED_RESTRICTED, sdkFile, typeOnly)).toEqual([]);
  });
});
