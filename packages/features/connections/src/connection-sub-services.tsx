/**
 * A connection's sub-services, for its owner: the toggles saved through the
 * sub-services act. A change that needs the vendor's consent returns an authorize URL
 * and re-enters the sign-in popup; one that needs consent and returns none cannot take
 * effect without a reconnect, and says so. A sign-in starts only while this view is open.
 */
import type { ConnectionView } from '@tai42/api-client';
import { AlertTriangleIcon, useApi, WriteFailure } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { outcomeLine } from './connect-outcome';
import { type SubServiceChoice, SubServicesCard } from './connection-detail-cards';
import { connectionKey, CONNECTIONS_KEY } from './keys';
import { ConnectorRefusalNotice, Notice, readConnectorRefusal } from './notice';
import { OAUTH_WRITE, useOAuthPopup } from './oauth';

export function ConnectionSubServices({
  connection,
  choices,
  onLine,
}: {
  readonly connection: ConnectionView;
  readonly choices: readonly SubServiceChoice[];
  /** The line a finished consent leaves; `null` clears it. */
  readonly onLine: (line: string | null) => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const id = connection.connection_id;
  const oauth = useOAuthPopup({
    onSuccess: (answer) => {
      void queryClient.invalidateQueries({ queryKey: connectionKey(id) });
      onLine(outcomeLine(answer, false));
    },
  });
  const [enabled, setEnabled] = useState<ReadonlySet<string> | null>(null);
  const effective = enabled ?? new Set(connection.enabled_sub_services);
  const [consentBlocked, setConsentBlocked] = useState(false);
  const save = useMutation({
    mutationFn: (subServices: string[]) => api.setSubServices(id, subServices),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: connectionKey(id) });
      void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
    },
  });
  const refusal = readConnectorRefusal(save.error);

  return (
    <>
      <SubServicesCard
        choices={choices}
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
          setConsentBlocked(false);
          onLine(null);
          oauth.clearNotice();
          save.mutate([...effective], {
            onSuccess: (result) => {
              setEnabled(new Set(result.enabled_sub_services));
              if (result.authorize_url !== null) oauth.start(result.authorize_url);
              else if (result.consent_required) setConsentBlocked(true);
            },
          });
        }}
      />
      {consentBlocked ? (
        <div role="alert" className="tai-warn-state tai-stack tai-stack-2">
          <strong className="tai-status tai-status-warn">
            <AlertTriangleIcon />
            Consent required
          </strong>
          <p>
            This change needs the vendor&rsquo;s consent, but no sign-in link was returned.
            Reconnect this connection to grant it.
          </p>
        </div>
      ) : null}
      {refusal !== null ? (
        <ConnectorRefusalNotice refusal={refusal} />
      ) : save.isError ? (
        <WriteFailure error={save.error} scope="sub-services" />
      ) : null}
      {oauth.notice !== null ? (
        <Notice notice={oauth.notice} onDismiss={oauth.clearNotice} scope={OAUTH_WRITE} />
      ) : null}
    </>
  );
}
