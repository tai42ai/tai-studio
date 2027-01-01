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
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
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

/** What a read of the client answered, `children` showing it; its wait or its failure until then. */
function ClientRead<T>({
  read,
  children,
}: {
  readonly read: UseQueryResult<T>;
  readonly children: (data: T) => ReactNode;
}): ReactNode {
  useRegisterRefreshableRead(read);
  if (read.isPending) return <Skeleton height={48} />;
  if (read.isLoadingError) {
    return (
      <ErrorState
        message={`Could not load the client credentials: ${errorMessage(read.error)}`}
        onRetry={() => {
          void read.refetch();
        }}
      />
    );
  }
  return children(read.data);
}

/** The stored client; its secret is never read back. */
function StoredClient({ connector: { id } }: Pick<CredentialsCardProps, 'connector'>): ReactNode {
  const api = useApi();
  const read = useQuery({
    queryKey: storedClientKey(id),
    queryFn: ({ signal }) => api.getVendorApp(id, signal),
  });
  return (
    <ClientRead read={read}>
      {({ client_id: clientId, token_endpoint_auth_method: method }) => (
        <FactList>
          <FactRow label="Client ID">
            <code className="tai-mono">{clientId}</code>
          </FactRow>
          {method !== null ? <FactRow label="Authentication">{method}</FactRow> : null}
        </FactList>
      )}
    </ClientRead>
  );
}

/** What a sign-in with no client set needs, where its service registers none by itself. */
function MissingClient({ connector }: Pick<CredentialsCardProps, 'connector'>): ReactNode {
  const read = useVendorAppRead(connector);
  return (
    <ClientRead read={read}>
      {({ discovery }) =>
        discovery.automatic_client !== 'none' ? null : (
          <>
            <p style={{ margin: 0 }}>
              {`The sign-in at ${discovery.authorization_servers.join(', ')} offers no automatic registration: register a client there with the redirect URLs below and paste its credentials.`}
            </p>
            <RedirectUris uris={discovery.redirect_uris} />
          </>
        )
      }
    </ClientRead>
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
