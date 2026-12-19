/**
 * The "Client credentials" dialog: the ID and secret of the app the deployment registered
 * by hand at a connector's sign-in service. It opens on the connector's discovery, so the
 * person sees the redirect URI to allow and the service the secret goes to before typing
 * it. The ID and secret start empty; the secret lives in this component's state alone,
 * never in a query or mutation, and is gone when the dialog closes.
 */
import {
  type ApiClient,
  ApiError,
  type ConnectorView,
  type VendorAppDiscovery,
} from '@tai42/api-client';
import {
  CopyField,
  Dialog,
  DialogForm,
  errorMessage,
  ErrorState,
  Field,
  Spinner,
  TextInput,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { vendorAppKey } from './keys';
import { signInChoice, SignInServiceField, UnlistedService } from './sign-in-service';
import { type ServerAct, type ServerActEnds, tellServerActEnd } from './use-server-act';

const ACT: ServerAct = 'client credentials';

const CHOOSE_SERVICE = 'Choose the sign-in service this app belongs to.';

/**
 * The sign-in service of the stored vendor app, or null where none is stored. A connector
 * whose server registers apps by itself reads as set with no vendor app stored: a `404`.
 */
async function storedIssuer(
  api: ApiClient,
  { item, id }: ConnectorView,
  signal: AbortSignal,
): Promise<string | null> {
  try {
    return (await api.getVendorApp(item, id, signal)).issuer;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

interface VendorAppRead {
  readonly discovery: VendorAppDiscovery;
  /** The sign-in service of the stored vendor app, or null where none is stored. */
  readonly stored: string | null;
}

/** The connector's discovery and its stored service, read once per opening of the dialog. */
function useVendorAppRead(connector: ConnectorView) {
  const api = useApi();
  return useQuery({
    queryKey: vendorAppKey(connector.item, connector.id),
    queryFn: async ({ signal }): Promise<VendorAppRead> => {
      const discovery = await api.getVendorAppDiscovery(connector.item, connector.id, signal);
      const stored = discovery.client_set ? await storedIssuer(api, connector, signal) : null;
      return { discovery, stored };
    },
    staleTime: Infinity,
    gcTime: 0,
  });
}

function choiceOf({ discovery, stored }: VendorAppRead) {
  return signInChoice(discovery.authorization_servers, stored);
}

function RedirectUri({ uri }: { readonly uri: string | null }): ReactNode {
  if (uri !== null) {
    return (
      <CopyField
        label="Redirect URI"
        value={uri}
        caption="Allow this address in the app's redirect settings."
        idPrefix="redirect-uri"
      />
    );
  }
  return (
    <div className="tai-field">
      <span className="tai-field-label">Redirect URI</span>
      <p className="tai-muted" style={{ margin: 0 }}>
        Sign-in cannot start from this address. Ask your operator to add it to the redirect
        allow-list.
      </p>
    </div>
  );
}

/** What the read found: the redirect URI to allow and the sign-in service. */
function FoundServices({
  found,
  issuer,
  onIssuer,
  asking,
  disabled,
}: {
  readonly found: VendorAppRead;
  readonly issuer: string | null;
  readonly onIssuer: (issuer: string) => void;
  /** Whether a service not yet chosen is asked for. */
  readonly asking: boolean;
  readonly disabled: boolean;
}): ReactNode {
  const { unlisted } = choiceOf(found);
  return (
    <>
      <RedirectUri uri={found.discovery.redirect_uri} />
      {unlisted !== null ? <UnlistedService issuer={unlisted} /> : null}
      <SignInServiceField
        listed={found.discovery.authorization_servers}
        issuer={issuer}
        onIssuer={onIssuer}
        error={asking && issuer === null ? CHOOSE_SERVICE : undefined}
        disabled={disabled}
      />
    </>
  );
}

function CredentialsForm({
  connector,
  saving,
  onSaving,
  ends,
  onClose,
}: {
  readonly connector: ConnectorView;
  readonly saving: boolean;
  readonly onSaving: (saving: boolean) => void;
  readonly ends: ServerActEnds;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const read = useVendorAppRead(connector);
  useRegisterRefreshableRead(read);
  const [chosen, setChosen] = useState<string | null>(null);
  const [clientId, setClientId] = useState('');
  const [clientIdTouched, setClientIdTouched] = useState(false);
  const [secret, setSecret] = useState('');

  const found = read.data ?? null;
  const issuer = chosen ?? (found === null ? null : choiceOf(found).preselected);
  const missingId = clientId.trim() === '';

  const save = async (): Promise<void> => {
    onSaving(true);
    try {
      const answer = api.setVendorApp(connector.item, connector.id, {
        client_id: clientId.trim(),
        client_secret: secret === '' ? null : secret,
        issuer,
      });
      void tellServerActEnd(ends, { act: ACT, service: connector.display_name }, answer);
      await answer;
    } finally {
      onSaving(false);
    }
  };

  return (
    <DialogForm
      submitLabel="Save"
      pendingLabel="Saving"
      errorScope={ACT}
      submitDisabled={issuer === null || missingId}
      cancelDisabled={saving}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="tai-stack">
        {read.isPending ? <Spinner label="Looking up" /> : null}
        {read.isLoadingError ? (
          <ErrorState
            message={errorMessage(read.error)}
            onRetry={() => {
              void read.refetch();
            }}
          />
        ) : null}
        {found !== null ? (
          <FoundServices
            found={found}
            issuer={issuer}
            onIssuer={setChosen}
            asking={clientIdTouched}
            disabled={saving}
          />
        ) : null}
        <Field
          label="Client ID"
          error={clientIdTouched && missingId ? 'A client ID is required.' : undefined}
        >
          <TextInput
            value={clientId}
            onChange={(event) => {
              setClientId(event.target.value);
            }}
            onBlur={() => {
              setClientIdTouched(true);
            }}
            autoComplete="off"
            spellCheck={false}
            disabled={found === null}
            readOnly={saving}
          />
        </Field>
        <Field label="Client secret" description="Leave empty for an app without a secret.">
          <TextInput
            type="password"
            value={secret}
            onChange={(event) => {
              setSecret(event.target.value);
            }}
            autoComplete="new-password"
            disabled={found === null}
            readOnly={saving}
          />
        </Field>
      </div>
    </DialogForm>
  );
}

export function ClientCredentialsDialog({
  connector,
  ends,
  onClose,
}: {
  /** The connector, with the installed item that ships it. */
  readonly connector: ConnectorView;
  /** How the save's ends are told. */
  readonly ends: ServerActEnds;
  /** The credentials were saved, or the dialog dismissed. */
  readonly onClose: () => void;
}): ReactNode {
  const [saving, setSaving] = useState(false);
  // The dialog shows a refused save while it is open: it stays until the answer.
  const close = (): void => {
    if (!saving) onClose();
  };
  return (
    <Dialog
      title={`Client credentials for ${connector.display_name}`}
      description="The ID and secret of the app you registered with this server's sign-in service."
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <CredentialsForm
        connector={connector}
        saving={saving}
        onSaving={setSaving}
        ends={ends}
        onClose={close}
      />
    </Dialog>
  );
}
