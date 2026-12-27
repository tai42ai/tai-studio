/**
 * The API keys tab: provisions and manages the deployment's API keys and the
 * scope → URL map the policy enforcer reads.
 *
 * Keys: a table of every key's payload (user_id, description, scopes) from
 * `listTokensPayload`. Creating a key returns the raw `sk-…` string ONCE; it is
 * shown in a copy box with a warning and is never stored client-side beyond that
 * dialog's lifetime. Editing changes description + scopes; revoking deletes the key
 * after a confirm.
 *
 * Access control: the scope ↔ URL map is managed by the `ScopesMapper` — it mounts
 * admin reads, so it is shown only to a caller whose projection reaches every one of
 * them; a scoped own-key caller sees only the keys table above.
 *
 * Every server-supplied string renders as ESCAPED text through the design-system
 * components. Failures surface loudly through <ErrorState>. Creating, editing and
 * revoking keys needs the caller's mint grant (its access reaches
 * `POST /api/auth/api-keys`; an owned key never mints); without it the tab lists the
 * caller's keys and a status line says minting is not permitted.
 */
import type { PrincipalRef } from '@tai42/api-client';
import {
  Button,
  errorMessage,
  ErrorState,
  type OwedEnd,
  Spinner,
  useApi,
  useCanWrite,
  useCapabilities,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

import {
  canGrantFullAccess,
  MINT_ROUTE,
  mintableScopeIds,
  POLICY_VERSIONS_ROUTE,
  projectionCanMint,
  scopeIdsOf,
  scopesMapperVisible,
} from './api-keys-gating';
import { CreateKeyDialog } from './CreateKeyDialog';
import { EditKeyDialog } from './EditKeyDialog';
import type { KeyPayload } from './key-owner';
import { authCapabilitiesKey, scopesKey, tokensPayloadKey } from './keys';
import { KeysTable } from './KeysTable';
import { MintedKeyDialog } from './MintedKeyDialog';
import { PolicyVersionsDialog } from './PolicyVersionsDialog';
import { RevokeKeyDialog } from './RevokeKeyDialog';
import { ScopesMapper } from './ScopesMapper';

const stackStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-4)',
};

const createGateStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-end',
  gap: 'var(--tai-space-1)',
};

const createNoteStyle: CSSProperties = {
  color: 'var(--tai-color-text-muted)',
  fontSize: 'var(--tai-text-sm)',
};

/**
 * The keys-card header control. Without the mint grant, a status line says minting is
 * not permitted; with it, a non-mintable deployment shows the disabled control and the
 * external-issuer note; otherwise the Create button renders.
 */
function CreateKeyControl({
  canWriteKeys,
  deploymentMintable,
  onCreate,
}: {
  readonly canWriteKeys: boolean;
  readonly deploymentMintable: boolean;
  readonly onCreate: () => void;
}): ReactNode {
  if (!canWriteKeys) {
    return (
      <span role="status" className="tai-muted">
        Your access does not permit minting keys.
      </span>
    );
  }
  if (!deploymentMintable) {
    return (
      <div style={createGateStyle}>
        <Button type="button" variant="primary" disabled>
          Create key
        </Button>
        <span style={createNoteStyle}>Keys are managed at the external issuer</span>
      </div>
    );
  }
  return (
    <Button type="button" variant="primary" onClick={onCreate}>
      Create key
    </Button>
  );
}

/** The dialog the tab holds open. */
type KeyDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly payload: KeyPayload }
  | { readonly kind: 'revoke'; readonly userId: string }
  | { readonly kind: 'policy'; readonly userId: string };

/** A minted key the person has not dismissed: it is shown this once. */
interface MintedKey {
  readonly apiKey: string;
  readonly principal: PrincipalRef | null;
}

/** The create, edit, revoke or policy-history dialog the tab holds open. */
function OpenKeyDialog({
  dialogs,
  canMint,
  dialogScopeIds,
  fullAccessAvailable,
  onMinted,
  scopeIds,
  publicId,
  readOnly,
  lineEnds,
  onOwed,
}: {
  readonly dialogs: ReturnType<typeof useOpenDialog<KeyDialog>>;
  readonly canMint: boolean;
  readonly dialogScopeIds: readonly string[];
  readonly fullAccessAvailable: boolean;
  readonly onMinted: (minted: MintedKey) => void;
  readonly scopeIds: readonly string[];
  readonly publicId: string;
  readonly readOnly: boolean;
  readonly lineEnds: WriteLineEnds;
  /** Told the server's text of a principal created whose create did not finish. */
  readonly onOwed: OwedEnd;
}): ReactNode {
  const { dialog, key } = dialogs;
  if (dialog === null) return null;
  const close = (): void => {
    dialogs.close(dialog);
  };
  const onFailed = dialogs.failureOfDialogAct(dialog, lineEnds.failed);
  switch (dialog.kind) {
    case 'create':
      return canMint ? (
        <CreateKeyDialog
          key={key}
          scopeIds={dialogScopeIds}
          fullAccessAvailable={fullAccessAvailable}
          onMinted={(apiKey, principal) => {
            onMinted({ apiKey, principal });
            close();
          }}
          onOwed={onOwed}
          onFailed={onFailed}
          onClose={close}
        />
      ) : null;
    case 'edit':
      return (
        <EditKeyDialog
          key={key}
          payload={dialog.payload}
          scopeIds={scopeIds}
          publicId={publicId}
          fullAccessAvailable={fullAccessAvailable}
          onFailed={onFailed}
          onClose={close}
        />
      );
    case 'revoke':
      return (
        <RevokeKeyDialog key={key} userId={dialog.userId} onFailed={onFailed} onClose={close} />
      );
    case 'policy':
      return (
        <PolicyVersionsDialog
          key={key}
          userId={dialog.userId}
          readOnly={readOnly}
          onFailed={onFailed}
          onClose={close}
        />
      );
  }
}

export interface ApiKeysTabProps {
  /** The deployment's public marker, served on the caller's projection — never a scope. */
  readonly publicId: string;
  /** The page's line of a write refused once its dialog, or the mapper, is gone. */
  readonly lineEnds: WriteLineEnds;
  /** Told the server's text of a principal created whose create did not finish. */
  readonly onOwed: OwedEnd;
}

export function ApiKeysTab({ publicId, lineEnds, onOwed }: ApiKeysTabProps): ReactNode {
  const api = useApi();
  const { state: capabilityState } = useCapabilities();
  const canWriteKeys = projectionCanMint(capabilityState, useCanWrite(MINT_ROUTE, 'POST'));
  const canReadHistory = useCanWrite(POLICY_VERSIONS_ROUTE, 'GET');

  const keysQuery = useQuery({
    queryKey: tokensPayloadKey,
    queryFn: ({ signal }) => api.listTokensPayload(signal),
  });
  const scopesQuery = useQuery({
    queryKey: scopesKey,
    queryFn: ({ signal }) => api.listScopes(signal),
  });
  // Whether this deployment can MINT keys locally. Fetched only with the mint grant
  // (a caller without it never consumes it), so a failing capabilities endpoint never
  // blocks the key list they can still view.
  const capabilitiesQuery = useQuery({
    queryKey: authCapabilitiesKey,
    queryFn: ({ signal }) => api.getAuthCapabilities(signal),
    enabled: canWriteKeys,
  });

  const dialogs = useOpenDialog<KeyDialog>();
  const open = (dialog: KeyDialog): void => {
    lineEnds.opened();
    dialogs.open(dialog);
  };
  const [minted, setMinted] = useState<MintedKey | null>(null);
  useRegisterRefreshableRead(keysQuery);
  useRegisterRefreshableRead(scopesQuery);
  useRegisterRefreshableRead(capabilitiesQuery);

  // Without the mint grant nothing reads the capabilities, so that read joins the whole-tab
  // gates and their Retry only with the grant. A failed re-read
  // keeps the tab, its open dialogs and their drafts; the screen's line says it.
  if (
    keysQuery.isLoadingError ||
    scopesQuery.isLoadingError ||
    (canWriteKeys && capabilitiesQuery.isLoadingError)
  ) {
    const error = keysQuery.isLoadingError
      ? keysQuery.error
      : scopesQuery.isLoadingError
        ? scopesQuery.error
        : capabilitiesQuery.error;
    return (
      <ErrorState
        message={errorMessage(error)}
        onRetry={() => {
          void keysQuery.refetch();
          void scopesQuery.refetch();
          if (canWriteKeys) void capabilitiesQuery.refetch();
        }}
      />
    );
  }
  if (
    keysQuery.isPending ||
    scopesQuery.isPending ||
    (canWriteKeys && capabilitiesQuery.isPending)
  ) {
    return <Spinner label="Loading API keys" />;
  }

  const keys = keysQuery.data;
  const scopes = scopesQuery.data;
  const scopeIds = scopeIdsOf(scopes, publicId);
  // Whether THIS deployment can mint locally (validator-only deployments cannot);
  // read only with the mint grant.
  const deploymentMintable = capabilitiesQuery.data?.mintable === true;
  const canMint = canWriteKeys && deploymentMintable;
  const dialogScopeIds = mintableScopeIds(scopeIds, capabilityState);

  return (
    <div style={stackStyle}>
      <KeysTable
        keys={keys}
        readOnly={!canWriteKeys}
        historyVisible={canReadHistory}
        headerAction={
          <CreateKeyControl
            canWriteKeys={canWriteKeys}
            deploymentMintable={deploymentMintable}
            onCreate={() => {
              open({ kind: 'create' });
            }}
          />
        }
        onEdit={(payload) => {
          open({ kind: 'edit', payload });
        }}
        onHistory={(userId) => {
          open({ kind: 'policy', userId });
        }}
        onRevoke={(userId) => {
          open({ kind: 'revoke', userId });
        }}
      />

      {scopesMapperVisible(capabilityState) ? (
        <ScopesMapper
          scopes={scopes}
          readOnly={!canWriteKeys}
          publicId={publicId}
          lineEnds={lineEnds}
        />
      ) : null}

      <OpenKeyDialog
        dialogs={dialogs}
        canMint={canMint}
        dialogScopeIds={dialogScopeIds}
        fullAccessAvailable={canGrantFullAccess(capabilityState)}
        onMinted={setMinted}
        scopeIds={scopeIds}
        publicId={publicId}
        readOnly={!canWriteKeys}
        lineEnds={lineEnds}
        onOwed={onOwed}
      />
      {minted !== null ? (
        <MintedKeyDialog
          apiKey={minted.apiKey}
          principal={minted.principal}
          onClose={() => {
            setMinted(null);
          }}
        />
      ) : null}
    </div>
  );
}
