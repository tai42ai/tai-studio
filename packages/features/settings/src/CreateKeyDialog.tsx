/**
 * The create-key dialog: collects user_id, description, scopes (or Full access) and
 * policy fields, refuses before sending what the server would refuse, mints a new
 * key, and hands the raw `sk-…` string back to the caller exactly once. The answer
 * is the key's only showing, so the dialog cannot be left while the create runs.
 */
import type { MeProjection, PrincipalRef } from '@tai42/api-client';
import {
  Button,
  Dialog,
  errorMessage,
  ErrorState,
  isFullProjection,
  useApi,
  useCapabilities,
  useNavigationGuard,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { principalLabel } from './api-keys-gating';
import {
  conditionWarningStyle,
  dialogActionsStyle,
  fieldHintStyle,
  fieldLabelStyle,
  formStyle,
  ownerLineStyle,
} from './api-keys-styles';
import { type CreateKeyBody, createKeyRequest } from './create-key-request';
import { KeyFormFields } from './KeyFormFields';
import { KeyOwnerPicker } from './KeyOwnerPicker';
import { tokensPayloadKey } from './keys';
import type { PolicyFields } from './policy-data';
import { PolicySection } from './PolicySection';

export const PRINCIPAL_HINT =
  "Required. Who owns the key: yourself, or a service principal for automation. The key never reaches past its owner's access.";

const PRINCIPAL_HINT_ID = 'create-key-principal-hint';

/**
 * The owning principal: the admin's picker (self by default, or a service
 * principal) with its hint, or the fixed "Owned by …" line a non-admin reads.
 */
function KeyOwnerField({
  isAdmin,
  projection,
  owner,
  onOwnerChange,
  onOwed,
  onFailed,
}: {
  readonly isAdmin: boolean;
  readonly projection: MeProjection | null;
  readonly owner: PrincipalRef | null;
  readonly onOwnerChange: (owner: PrincipalRef | null) => void;
  readonly onOwed: (text: string) => void;
  readonly onFailed: WriteLineEnds['failed'];
}): ReactNode {
  return (
    <div>
      <span style={fieldLabelStyle}>Principal</span>
      {isAdmin && projection !== null ? (
        <>
          <p id={PRINCIPAL_HINT_ID} className="tai-field-hint" style={fieldHintStyle}>
            {PRINCIPAL_HINT}
          </p>
          <KeyOwnerPicker
            selfPrincipal={projection.principal ?? null}
            value={owner}
            describedBy={PRINCIPAL_HINT_ID}
            onChange={onOwnerChange}
            onOwed={onOwed}
            onFailed={onFailed}
          />
        </>
      ) : (
        <p style={ownerLineStyle}>
          Owned by{' '}
          {projection !== null ? (principalLabel(projection) ?? 'your account') : 'your account'}
        </p>
      )}
    </div>
  );
}

export function CreateKeyDialog({
  scopeIds,
  fullAccessAvailable,
  onMinted,
  onOwed,
  onFailed,
  onClose,
}: {
  readonly scopeIds: readonly string[];
  /** Whether the caller may grant Full access (the universal scope). */
  readonly fullAccessAvailable: boolean;
  /** The key was minted: the host closes the dialog. */
  readonly onMinted: (apiKey: string, principal: PrincipalRef | null) => void;
  /** Told the server's text of a principal the owner picker created whose create did not finish,
   *  once the dialog is gone. */
  readonly onOwed: (text: string) => void;
  /** Told a principal's refused create in the owner picker whose form is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const { state: capabilityState } = useCapabilities();
  const projection = capabilityState.status === 'ready' ? capabilityState.projection : null;
  const isAdmin = projection !== null && isFullProjection(projection);
  const [userId, setUserId] = useState('');
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [fullAccess, setFullAccess] = useState(false);
  const [policyFields, setPolicyFields] = useState<PolicyFields>({});
  const [conditionTestFailed, setConditionTestFailed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // The principal that will own the minted key: the caller's own principal by
  // default (self-ownership), swapped by the admin picker to a service principal.
  const [owner, setOwner] = useState<PrincipalRef | null>(projection?.principal ?? null);
  const mutation = useMutation({
    mutationFn: ({ body }: { readonly body: CreateKeyBody; readonly owner: PrincipalRef | null }) =>
      api.createApiKey(body),
    onSuccess: (apiKey, sent) => {
      void queryClient.invalidateQueries({ queryKey: tokensPayloadKey });
      onMinted(apiKey, sent.owner);
    },
  });
  useNavigationGuard(mutation.isPending, () => false);

  const submit = (): void => {
    // A submit starts with no verdict of an earlier save.
    mutation.reset();
    setFormError(null);
    const request = createKeyRequest({
      userId,
      description,
      fullAccess,
      selected,
      policyFields,
      isAdmin,
      owner,
      fullAccessAvailable,
    });
    if ('refusal' in request) {
      setFormError(request.refusal);
      return;
    }
    // A failed condition Test does NOT block save — the server re-validates at
    // enforcement; a non-blocking warning next to Save is the only signal.
    mutation.mutate({ body: request.body, owner });
  };

  return (
    <Dialog
      title="Create API key"
      open
      dismissable={!mutation.isPending}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <div style={formStyle}>
        <KeyOwnerField
          isAdmin={isAdmin}
          projection={projection}
          owner={owner}
          onOwnerChange={setOwner}
          onOwed={onOwed}
          onFailed={onFailed}
        />
        <KeyFormFields
          userId={userId}
          onUserIdChange={setUserId}
          description={description}
          onDescriptionChange={setDescription}
          scopeIds={scopeIds}
          selected={selected}
          onSelectedChange={setSelected}
          fullAccess={fullAccess}
          fullAccessAvailable={fullAccessAvailable}
          onFullAccessChange={setFullAccess}
        />
        <PolicySection
          idPrefix="create-key"
          onChange={setPolicyFields}
          onConditionTestFailedChange={setConditionTestFailed}
        />
        {formError !== null ? (
          <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
            {formError}
          </p>
        ) : null}
        {mutation.isError ? <ErrorState message={errorMessage(mutation.error)} /> : null}
      </div>
      {conditionTestFailed ? (
        <p role="status" style={conditionWarningStyle}>
          The condition failed its last test. You can still save — the server re-validates the
          condition at enforcement.
        </p>
      ) : null}
      <div style={dialogActionsStyle}>
        <Button type="button" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          onClick={submit}
          pending={mutation.isPending}
          pendingLabel="Creating"
        >
          Create
        </Button>
      </div>
    </Dialog>
  );
}
