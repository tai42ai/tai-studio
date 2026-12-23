/** The "Add MCP server" dialog's rules and the install's body they build. */
import { describe, expect, it } from 'vitest';

import {
  ADDRESS_ERROR,
  addressError,
  draftErrors,
  draftOf,
  IDENTIFIER_ERROR,
  installBodyOf,
  issuerHost,
  NAME_ERROR,
} from './add-server-model';

describe('addressError', () => {
  it.each([
    'https://mcp.example.com/mcp',
    '  https://mcp.example.com/mcp  ',
    'http://localhost:8080/mcp',
    'http://127.0.0.1/mcp',
    'http://127.4.5.6/mcp',
    'http://[::1]:8080/mcp',
  ])('takes %s', (address) => {
    expect(addressError(address)).toBeNull();
  });

  it.each([
    '',
    'mcp.example.com',
    'http://mcp.example.com/mcp',
    'http://127.0.0.1.example.com/mcp',
    'ftp://localhost/mcp',
  ])('refuses "%s"', (address) => {
    expect(addressError(address)).toBe(ADDRESS_ERROR);
  });
});

describe('draftErrors', () => {
  const draft = { identifier: 'remote_files', name: 'Remote files', scopes: '' };

  it('takes a lowercase identifier and a name', () => {
    expect(draftErrors(draft)).toEqual({ identifier: null, name: null });
  });

  it.each(['', 'Remote', '1files', '_files', 'remote-files'])(
    'refuses the identifier "%s"',
    (identifier) => {
      expect(draftErrors({ ...draft, identifier }).identifier).toBe(IDENTIFIER_ERROR);
    },
  );

  it('refuses a blank name', () => {
    expect(draftErrors({ ...draft, name: '  ' }).name).toBe(NAME_ERROR);
  });
});

it('fills the fields from the look-up, the scopes separated by spaces', () => {
  expect(
    draftOf({
      url: 'https://mcp.example.com/mcp',
      resource: 'https://mcp.example.com/mcp',
      resource_name: null,
      issuer: 'https://login.example.com',
      authorization_servers: ['https://login.example.com'],
      registration_supported: true,
      automatic_client: true,
      scopes_supported: ['files.read', 'files.write'],
      suggested_id: 'remote_files',
      suggested_display_name: 'Remote files',
      redirect_uri: null,
    }),
  ).toEqual({ identifier: 'remote_files', name: 'Remote files', scopes: 'files.read files.write' });
});

it('builds the body from the trimmed fields, the scopes split at any run of spaces', () => {
  expect(
    installBodyOf('https://mcp.example.com/mcp', {
      identifier: ' remote_files ',
      name: ' Remote files ',
      scopes: '  files.read   files.write ',
    }),
  ).toEqual({
    address: 'https://mcp.example.com/mcp',
    name: 'remote_files',
    display_name: 'Remote files',
    scopes: ['files.read', 'files.write'],
  });
});

it('sends no scope for an emptied field', () => {
  expect(installBodyOf('https://a.example', { identifier: 'a', name: 'A', scopes: ' ' })).toEqual(
    expect.objectContaining({ scopes: [] }),
  );
});

it("reads a sign-in service's host with its port", () => {
  expect(issuerHost('https://login.example.com:8443/tenant')).toBe('login.example.com:8443');
});
