/**
 * A connection's sub-services, for its owner: the toggles saved through the
 * sub-services act, read-only where the owner's access does not reach it. A change that
 * needs the vendor's consent returns an authorize URL and re-enters the sign-in popup; a
 * sign-in starts only while this view is open. How the save and its sign-in end are the
 * detail's lines.
 */
import { type ApiClient, apiRoutes, type ConnectionView } from '@tai42/api-client';
import { type ActEnd, coversOwnerAct, useApi, useCapabilities } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useState } from 'react';

import type { FlowAnswer } from './connect-outcome';
import { type SubServiceChoice, SubServicesCard } from './connection-detail-cards';
import { type OAuthNotice, useOAuthPopup } from './oauth';
import { refreshConnection } from './refresh-connection';

/** The sub-services act's answer. */
export type SubServicesSaved = Awaited<ReturnType<ApiClient['setSubServices']>>;

/** The detail's ends of the sub-services act and the sign-in it may start. */
export interface SubServicesEnds {
  /** An act begun on the detail: its standing line ends. */
  readonly lineEnded: () => void;
  readonly subServices: ActEnd<SubServicesSaved>;
  /** A finished sign-in's answer, and the connector it signed in to. */
  readonly connected: (answer: FlowAnswer, connectorId: string) => void;
  /** A sign-in that ended without a connection. */
  readonly notConnected: (notice: OAuthNotice) => void;
}

export function ConnectionSubServices({
  connection,
  choices,
  ends,
}: {
  readonly connection: ConnectionView;
  readonly choices: readonly SubServiceChoice[];
  readonly ends: SubServicesEnds;
}): ReactNode {
  const api = useApi();
  const { state } = useCapabilities();
  const queryClient = useQueryClient();
  const id = connection.connection_id;
  const oauth = useOAuthPopup({
    onSuccess: (made) => {
      ends.connected({ ...made, ask: null }, connection.connector_id);
    },
    onFailure: ends.notConnected,
  });
  const [enabled, setEnabled] = useState<ReadonlySet<string> | null>(null);
  const effective = enabled ?? new Set(connection.enabled_sub_services);
  const save = useMutation({
    mutationFn: (subServices: string[]) =>
      api.setSubServices(id, { enabled_sub_services: subServices }),
    onSuccess: (result) => {
      refreshConnection(queryClient, id);
      ends.subServices.onDone(result);
    },
    onError: (error) => {
      ends.subServices.onFailed(error);
    },
  });

  return (
    <SubServicesCard
      choices={choices}
      canSave={coversOwnerAct(
        state,
        connection.owner,
        apiRoutes.put_api_connections_connection_id_sub_services,
      )}
      effectiveEnabled={effective}
      busy={save.isPending || oauth.pending}
      savePending={save.isPending}
      onToggle={(choice, checked) => {
        const next = new Set(effective);
        if (checked) next.add(choice);
        else next.delete(choice);
        setEnabled(next);
      }}
      onSave={() => {
        ends.lineEnded();
        save.mutate([...effective], {
          onSuccess: (result) => {
            setEnabled(new Set(result.enabled_sub_services));
            if (result.authorize_url !== null) {
              oauth.start(result.authorize_url, {
                connector: connection.connector_id,
                ask: null,
                pendingAct: null,
              });
            }
          },
        });
      }}
    />
  );
}
