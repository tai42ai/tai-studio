/**
 * The acts on a connector itself: its maker's delete, and an administrator's removal of its
 * client credentials. Each tells its view's end how it ended from the act itself, so the end
 * runs whatever became of the dialog that started it.
 */
import type { ConnectorEdited, ConnectorRead, ListedConnector } from '@tai42/api-client';
import {
  type ActEnd,
  type ActFailure,
  readAgain,
  type ShareRefusal,
  useApi,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { CredentialsSaveEnd } from './credentials-save';
import { connectionsKey, connectorKey, connectorsKey, vendorAppKey } from './keys';
import type { ConnectionActEnds } from './use-connection-acts';

/** An act on a connector the server refused. */
export interface ConnectorActFailure {
  readonly connector: ListedConnector;
  readonly error: unknown;
}

/** A share or unshare of a connector the server refused. */
export interface ConnectorShareRefusal {
  readonly connector: ListedConnector;
  readonly refusal: ShareRefusal;
}

/** A connector deleted, and how many of its connections went with it. */
export interface DeletedConnector {
  readonly connector: ListedConnector;
  readonly revoked: number;
}

/** The ends of every act a view of connectors runs, on them and on their connections. */
export interface ViewActEnds extends ConnectionActEnds {
  readonly credentials: CredentialsSaveEnd;
  readonly credentialsRemoved: ActEnd<void, ConnectorActFailure>;
  readonly connectorShare: ActFailure<ConnectorShareRefusal>;
  /** An edit that went through; a refused one shows in its dialog, which stays until the answer. */
  readonly edited: (answer: ConnectorEdited) => void;
  readonly deleted: ActEnd<DeletedConnector, ConnectorActFailure>;
}

export function useDeleteConnector(connector: ListedConnector, end: ViewActEnds['deleted']) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.deleteConnector(connector.id),
    onSuccess: ({ revoked_connections: revoked }) => {
      queryClient.removeQueries({ queryKey: connectorKey(connector.id) });
      void readAgain(queryClient, connectorsKey);
      void readAgain(queryClient, connectionsKey);
      end.onDone({ connector, revoked });
    },
    onError: (error) => {
      end.onFailed({ connector, error });
    },
  });
}

export function useRemoveCredentials(
  connector: ListedConnector,
  end: ViewActEnds['credentialsRemoved'],
) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.deleteVendorApp(connector.id),
    onSuccess: () => {
      // The page turns to the client that is missing before its stored one could be read again.
      queryClient.setQueryData<ConnectorRead>(
        connectorKey(connector.id),
        (read) => read && { ...read, client_credentials: 'not set' },
      );
      queryClient.removeQueries({ queryKey: vendorAppKey(connector.id) });
      void readAgain(queryClient, connectorsKey);
      end.onDone();
    },
    onError: (error) => {
      end.onFailed({ connector, error });
    },
  });
}
