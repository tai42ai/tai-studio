/**
 * A connection's sub-services, for its owner: a box each, saved as it is changed, read-only
 * where the owner's access does not reach the save. A change that needs the vendor's consent
 * returns an authorize URL and opens the sign-in window; it starts only while this view is open.
 * What a save or its consent stored is the listed connection's at once, before it is read again.
 * How the save and its sign-in end are the caller's lines; a dialog shows a failure itself.
 */
import {
  type ApiClient,
  apiRoutes,
  type ConnectionView,
  type ListedConnector,
} from '@tai42/api-client';
import {
  type ActEnd,
  type ActFailure,
  Button,
  Checkbox,
  coversOwnerAct,
  Dialog,
  OutsideAccessNote,
  useApi,
  useCapabilities,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useRef } from 'react';

import type { FlowAnswer } from './connect-outcome';
import { FactList, FactRow } from './fact-list';
import { Notice } from './notice';
import { OAUTH_WRITE, type OAuthNotice, useOAuthPopup } from './oauth';
import { refreshConnection, storeListed } from './refresh-connection';
import type { ConnectionActFailure } from './use-connection-acts';

/** The sub-services act's answer. */
export type SubServicesSaved = Awaited<ReturnType<ApiClient['setSubServices']>>;

/** The ends of the sub-services act and of the sign-in it may start. */
export interface SubServicesEnds {
  /** An act began: the line that stands ends. */
  readonly onStarted: () => void;
  readonly saved: ActEnd<SubServicesSaved, ConnectionActFailure>;
  /** A finished sign-in's answer, and the connector it signed in to. */
  readonly onConnected: (answer: FlowAnswer, connectorId: string) => void;
  /** A sign-in that ended without a connection. */
  readonly signIn: ActFailure<OAuthNotice>;
}

/** The set a box's change asks for; `on` is the sub-service it turns on, `null` where it turns one off. */
interface Asked {
  readonly enabled: readonly string[];
  readonly on: string | null;
}

export interface ConnectionSubServicesProps {
  readonly connection: ConnectionView;
  readonly connector: ListedConnector;
  readonly ends: SubServicesEnds;
}

/** Whether a connection of `connector` has sub-services to pick from. */
export function picksSubServices(connector: ListedConnector): boolean {
  return connector.sub_services.length > 1;
}

function SubServicesFields({
  connection,
  connector,
  ends,
  showsFailures,
}: ConnectionSubServicesProps & {
  /** Whether a failure shows here too: in a dialog, which hides the view's line. */
  readonly showsFailures: boolean;
}): ReactNode {
  const api = useApi();
  const { state } = useCapabilities();
  const queryClient = useQueryClient();
  const id = connection.connection_id;
  const asked = useRef<Asked | null>(null);
  const stored = (enabled: readonly string[]): void => {
    storeListed(queryClient, id, { enabled_sub_services: [...enabled] });
  };
  const oauth = useOAuthPopup({
    onSuccess: (answer) => {
      if (asked.current !== null) stored(asked.current.enabled);
      ends.onConnected(answer, connection.connector_id);
    },
    onFailure: ends.signIn.onFailed,
  });
  const save = useMutation({
    mutationFn: ({ enabled }: Asked) =>
      api.setSubServices(id, { enabled_sub_services: [...enabled] }),
    onSuccess: (result) => {
      stored(result.enabled_sub_services);
      refreshConnection(queryClient, id);
      ends.saved.onDone(result);
    },
    onError: (error) => {
      ends.saved.onFailed({ id, error });
    },
  });

  if (!coversOwnerAct(state, connection.owner, SUB_SERVICES_ROUTE)) {
    return (
      <>
        <FactList>
          {connector.sub_services.map((sub) => (
            <FactRow key={sub.id} label={sub.display_name}>
              {connection.enabled_sub_services.includes(sub.id) ? 'On' : 'Off'}
            </FactRow>
          ))}
        </FactList>
        <OutsideAccessNote>
          Saving sub-services is outside your access — they are shown read-only.
        </OutsideAccessNote>
      </>
    );
  }

  const shown = save.isPending ? save.variables.enabled : connection.enabled_sub_services;
  const held = save.isPending || oauth.pending;
  const change = (sub: string, on: boolean): void => {
    const enabled = on ? [...shown, sub] : shown.filter((other) => other !== sub);
    const next: Asked = { enabled, on: on ? sub : null };
    asked.current = next;
    ends.onStarted();
    oauth.clearNotice();
    save.mutate(next, {
      onSuccess: (result) => {
        if (result.authorize_url !== null) {
          oauth.start(result.authorize_url, {
            connector: connection.connector_id,
            ask: null,
            pendingAct: null,
          });
        }
      },
    });
  };
  const consenting = connector.sub_services.find((sub) => sub.id === save.variables?.on);
  return (
    <>
      {connector.sub_services.map((sub) => (
        <Checkbox
          key={sub.id}
          label={sub.display_name}
          checked={shown.includes(sub.id)}
          aria-disabled={held}
          onCheckedChange={(on) => {
            change(sub.id, on);
          }}
        />
      ))}
      <p role="status" className="tai-status" style={{ margin: 0 }}>
        {oauth.waiting && consenting !== undefined
          ? `${connector.display_name} asks your consent for ${consenting.display_name}.`
          : null}
      </p>
      {showsFailures && save.error !== null ? (
        <WriteFailure error={save.error} scope="sub-services" />
      ) : null}
      {showsFailures && oauth.notice !== null ? (
        <Notice notice={oauth.notice} onDismiss={oauth.clearNotice} scope={OAUTH_WRITE} />
      ) : null}
    </>
  );
}

const SUB_SERVICES_ROUTE = apiRoutes.put_api_connections_connection_id_sub_services;

/** The boxes as a part of the connection's own facts. */
export function ConnectionSubServices(props: ConnectionSubServicesProps): ReactNode {
  return (
    <fieldset
      className="tai-stack tai-stack-2"
      style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}
    >
      <legend className="tai-field-label">Sub-services</legend>
      <SubServicesFields {...props} showsFailures={false} />
    </fieldset>
  );
}

/** The boxes in a dialog, opened from a menu; it closes where the change needs a consent it got no link for. */
export function SubServicesDialog({
  ends,
  onClose,
  ...rest
}: ConnectionSubServicesProps & { readonly onClose: () => void }): ReactNode {
  return (
    <Dialog
      title={`Sub-services of ${rest.connector.display_name}`}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <div className="tai-stack tai-stack-2">
        <SubServicesFields
          {...rest}
          ends={{
            ...ends,
            saved: {
              ...ends.saved,
              onDone: (result) => {
                ends.saved.onDone(result);
                if (result.consent_required && result.authorize_url === null) onClose();
              },
            },
          }}
          showsFailures
        />
      </div>
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Close
        </Button>
      </div>
    </Dialog>
  );
}
