/**
 * The "Add MCP server" dialog's model, pure: the address rule checked before a look-up,
 * the fields a look-up fills, their rules, and the install's body. The server stays the
 * authority on every rule checked here.
 */
import type { ApiClient, MarketplaceInstallBody } from '@tai42/api-client';

/** What the look-up of an address answers. */
export type DiscoveredServer = Awaited<ReturnType<ApiClient['lookUpMarketplaceAddress']>>;

export const ADDRESS_ERROR = 'Enter an https address.';
export const NAME_ERROR = 'A name is required.';
export const IDENTIFIER_ERROR =
  'Use lowercase letters, digits and underscores, starting with a letter.';

const IDENTIFIER_RULE = /^[a-z][a-z0-9_]*$/;

/** A hostname, as `URL` writes it, that names this machine. */
const LOOPBACK_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;

/** The error of a server address that is neither `https:` nor `http:` on a loopback host, or null. */
export function addressError(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return ADDRESS_ERROR;
  }
  if (url.protocol === 'https:') return null;
  return url.protocol === 'http:' && LOOPBACK_HOST.test(url.hostname) ? null : ADDRESS_ERROR;
}

/** The fields of the dialog's second step, as typed. */
export interface ServerDraft {
  readonly identifier: string;
  readonly name: string;
  /** The scopes, separated by spaces. */
  readonly scopes: string;
}

/** The fields as the look-up fills them. */
export function draftOf(found: DiscoveredServer): ServerDraft {
  return {
    identifier: found.suggested_id,
    name: found.suggested_display_name,
    scopes: found.scopes_supported.join(' '),
  };
}

export interface DraftErrors {
  readonly identifier: string | null;
  readonly name: string | null;
}

export function draftErrors(draft: ServerDraft): DraftErrors {
  return {
    identifier: IDENTIFIER_RULE.test(draft.identifier.trim()) ? null : IDENTIFIER_ERROR,
    name: draft.name.trim() === '' ? NAME_ERROR : null,
  };
}

/** The install's body for the looked-up address and the fields. */
export function installBodyOf(address: string, draft: ServerDraft): MarketplaceInstallBody {
  return {
    address,
    name: draft.identifier.trim(),
    display_name: draft.name.trim(),
    scopes: draft.scopes.split(/\s+/).filter((scope) => scope !== ''),
  };
}

/** The host, with its port where it has one, of a sign-in service's address. */
export function issuerHost(issuer: string): string {
  return new URL(issuer).host;
}
