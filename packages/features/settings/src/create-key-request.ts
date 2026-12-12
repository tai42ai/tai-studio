/**
 * What the create-key dialog sends: the body its fields make, or the first line
 * that refuses them before any request.
 */
import type { ApiClient, PrincipalRef } from '@tai42/api-client';

import { keyFormError, keyScopes } from './key-form-rules';
import { KEY_USER_ID_LABEL } from './KeyFormFields';
import type { PolicyFields } from './policy-data';

export type CreateKeyBody = Parameters<ApiClient['createApiKey']>[0];

const OWNER_REQUIRED = 'Choose the principal that owns this key.';

export function createKeyRequest(fields: {
  readonly userId: string;
  readonly description: string;
  readonly fullAccess: boolean;
  readonly selected: ReadonlySet<string>;
  readonly policyFields: PolicyFields;
  /** Whether the caller names the owner; a non-admin sends none and the server forces self-ownership. */
  readonly isAdmin: boolean;
  readonly owner: PrincipalRef | null;
  readonly fullAccessAvailable: boolean;
}): { readonly body: CreateKeyBody } | { readonly refusal: string } {
  if (fields.userId.trim().length === 0) return { refusal: `${KEY_USER_ID_LABEL} is required.` };
  if (fields.isAdmin && fields.owner === null) return { refusal: OWNER_REQUIRED };
  const scopes = keyScopes(fields.fullAccess, fields.selected);
  const refusal = keyFormError({
    description: fields.description,
    scopes,
    condition: fields.policyFields.condition,
    fullAccessOffered: fields.fullAccessAvailable,
  });
  if (refusal !== null) return { refusal };
  return {
    body: {
      user_id: fields.userId,
      description: fields.description,
      scopes,
      ...(fields.isAdmin && fields.owner !== null ? { owner_user_id: fields.owner.user_id } : {}),
      ...fields.policyFields,
    },
  };
}
