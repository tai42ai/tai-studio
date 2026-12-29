/**
 * The client credentials an administrator set for a plugin's connector, with their replacement
 * and removal; where none is set, what a sign-in needs before anyone can use it.
 */
import type { ListedConnector } from '@tai42/api-client';
import {
  Button,
  errorMessage,
  ErrorState,
  Skeleton,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { RedirectUris, useVendorAppRead } from './client-credentials-dialog';
import { DetailCard } from './detail-card';
import { FactList, FactRow } from './fact-list';
import { storedClientKey } from './keys';
import type { ScreenDialog } from './screen-dialog';

interface CredentialsCardProps {
  readonly connector: ListedConnector;
  readonly openDialog: (dialog: ScreenDialog) => void;
}

function Failed({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}): ReactNode {
  return (
    <ErrorState
      message={`Could not load the client credentials: ${errorMessage(error)}`}
      onRetry={onRetry}
    />
  );
}

/** The stored client; its secret is never read back. */
function StoredClient({ connector: { id } }: Pick<CredentialsCardProps, 'connector'>): ReactNode {
  const api = useApi();
  const read = useQuery({
    queryKey: storedClientKey(id),
    queryFn: ({ signal }) => api.getVendorApp(id, signal),
  });
  useRegisterRefreshableRead(read);
  if (read.isPending) return <Skeleton height={48} />;
  if (read.isLoadingError) {
    return (
      <Failed
        error={read.error}
        onRetry={() => {
          void read.refetch();
        }}
      />
    );
  }
  const { client_id: clientId, token_endpoint_auth_method: method } = read.data;
  return (
    <FactList>
      <FactRow label="Client ID">
        <code className="tai-mono">{clientId}</code>
      </FactRow>
      {method !== null ? <FactRow label="Authentication">{method}</FactRow> : null}
    </FactList>
  );
}

/** What a sign-in with no client set needs, where its service registers none by itself. */
function MissingClient({ connector }: Pick<CredentialsCardProps, 'connector'>): ReactNode {
  const read = useVendorAppRead(connector);
  useRegisterRefreshableRead(read);
  if (read.isPending) return <Skeleton height={48} />;
  if (read.isLoadingError) {
    return (
      <Failed
        error={read.error}
        onRetry={() => {
          void read.refetch();
        }}
      />
    );
  }
  const { discovery } = read.data;
  if (discovery.automatic_client !== 'none') return null;
  return (
    <>
      <p style={{ margin: 0 }}>
        {`The sign-in at ${discovery.authorization_servers.join(', ')} offers no automatic registration: register a client there with the redirect URLs below and paste its credentials.`}
      </p>
      <RedirectUris uris={discovery.redirect_uris} />
    </>
  );
}

export function ConnectorCredentialsCard({
  connector,
  openDialog,
}: CredentialsCardProps): ReactNode {
  const set = connector.client_credentials === 'set';
  return (
    <DetailCard title="Client credentials">
      <strong>{set ? 'Set' : 'Not set'}</strong>
      {set ? <StoredClient connector={connector} /> : <MissingClient connector={connector} />}
      <div className="tai-row">
        <Button
          onClick={() => {
            openDialog({ kind: 'credentials', connector });
          }}
        >
          {set ? 'Replace…' : 'Set…'}
        </Button>
        {set ? (
          <Button
            onClick={() => {
              openDialog({ kind: 'remove-credentials', connector });
            }}
          >
            Remove
          </Button>
        ) : null}
      </div>
    </DetailCard>
  );
}
