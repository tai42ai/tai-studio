/** API-key payload and mint/edit/revoke response schemas. */
import { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';

/** The per-key payloads (`GET /api/auth/tokens-payload`). `policy_data` holds the claims the
 * server owns ({@link serverOwnedPolicyClaims}) beside the author's own values. `principal`
 * is the key's OWNER (`null` for a key whose principal row is absent), `orphaned` is `true`
 * for a key whose owning principal row is gone. */
export const tokensPayload = openapi.tokenPayloadList;
export type TokensPayload = z.infer<typeof tokensPayload>;

/** The names of the `policy_data` claims the server owns: the stable per-mint fingerprint, the
 * owning principal, and the disabled mark. An edit without them keeps each as stored. */
export const serverOwnedPolicyClaims = ['key_fingerprint', 'owner_user_id', 'disabled'] as const;
export type ServerOwnedPolicyClaim = (typeof serverOwnedPolicyClaims)[number];

// Hand-written: the client narrows the mint reply to the raw key it shows once.
/** Mint reply `{ api_key, key_fingerprint }` narrowed to the raw `sk-…` key,
 *  returned once at creation and never again. */
export const createdApiKey = openapi.apiKeyCreateResult.transform((minted) => minted.api_key);
export const editApiKeyResult = openapi.userUpdateAck;
export const revokeApiKeyResult = openapi.revokeAck;
