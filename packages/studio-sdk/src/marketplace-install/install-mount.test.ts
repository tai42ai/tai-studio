/**
 * Unit tests for the pure install model: the env collection and the install/update body
 * assembly.
 */
import { describe, expect, it } from 'vitest';

import { buildInstallExtras, collectEnv } from './install-mount';

describe('collectEnv', () => {
  it('omits a blank var and masks a filled var only when its toggle is on', () => {
    const { env, secretKeys } = collectEnv(
      ['A', 'B', 'C'],
      { A: 'a', B: '', C: 'c' },
      { A: true, C: false },
    );
    // B is blank → omitted entirely; A's toggle is on → masked; C's toggle is off.
    expect(env).toEqual({ A: 'a', C: 'c' });
    expect(secretKeys).toEqual(['A']);
  });

  it('masks only a var whose toggle is explicitly on: an off OR unset var stays out of secret_keys', () => {
    // A var ABSENT from the secret map (MARKER) is masked only if turned on.
    const { env, secretKeys } = collectEnv(
      ['CLIENT_ID', 'CLIENT_SECRET', 'MARKER'],
      { CLIENT_ID: 'id', CLIENT_SECRET: 'sh', MARKER: 'm' },
      { CLIENT_ID: false, CLIENT_SECRET: true },
    );
    expect(env).toEqual({ CLIENT_ID: 'id', CLIENT_SECRET: 'sh', MARKER: 'm' });
    expect(secretKeys).toEqual(['CLIENT_SECRET']);
  });
});

describe('buildInstallExtras', () => {
  it('sends the bases and the acceptance of a version with routes', () => {
    const routes = { route_mounts: { web: 'x' }, accept_public_routes: true };
    expect(buildInstallExtras('1.0.0', routes, [], {}, {})).toEqual({
      version: '1.0.0',
      ...routes,
    });
  });

  it('names neither bases nor an acceptance for a version without routes', () => {
    expect(buildInstallExtras('1.0.0', null, [], {}, {})).toEqual({ version: '1.0.0' });
  });

  it('attaches filled env and its secret keys', () => {
    const extras = buildInstallExtras(
      '1.0.0',
      null,
      ['TOKEN', 'ID'],
      { TOKEN: 'abc', ID: '' },
      { TOKEN: true, ID: false },
    );
    expect(extras.env).toEqual({ TOKEN: 'abc' });
    expect(extras.secret_keys).toEqual(['TOKEN']);
  });

  it('omits env entirely when nothing was filled', () => {
    const extras = buildInstallExtras('1.0.0', null, ['TOKEN'], {}, { TOKEN: true });
    expect(extras).toEqual({ version: '1.0.0' });
  });
});
