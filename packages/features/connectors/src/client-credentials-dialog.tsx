/**
 * The "Client credentials" dialog, and the form it holds: the client the deployment registered
 * by hand at a connector's sign-in service. It opens on the connector's discovery, so the
 * person sees the redirect URLs to allow and the service the secret goes to before typing it.
 * The secret lives in the form's state alone, never in a query or mutation, and is gone when
 * the form is.
 */
import {
  type ApiClient,
  ApiError,
  type ListedConnector,
  refusedFieldFromError,
  type VendorAppDiscovery,
} from '@tai42/api-client';
import {
  CopyField,
  Dialog,
  DialogForm,
  errorMessage,
  ErrorState,
  readAgain,
  Spinner,
  useApi,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useRef, useState } from 'react';

import {
  clientBodyOf,
  type ClientDraft,
  ClientFields,
  clientIdMissing,
  EMPTY_CLIENT,
} from './client-fields';
import {
  CREDENTIALS_WRITE,
  type CredentialsSaveEnd,
  tellCredentialsSaveEnd,
} from './credentials-save';
import { connectorsKey, vendorAppKey } from './keys';
import { signInChoice, SignInServiceField, UnlistedService } from './sign-in-service';

const CHOOSE_SERVICE = 'Choose the sign-in service this client is registered at.';

/**
 * The sign-in service of the stored vendor app, or null where none is stored: a `404`, which a
 * connector read as set answers where its vendor app was removed since.
 */
async function storedIssuer(
  api: ApiClient,
  { id }: ListedConnector,
  signal: AbortSignal,
): Promise<string | null> {
  try {
    return (await api.getVendorApp(id, signal)).issuer;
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

/** The connector's discovery and its stored service, read once while anything shows them. */
export function useVendorAppRead(connector: ListedConnector) {
  const api = useApi();
  return useQuery({
    queryKey: vendorAppKey(connector.id),
    queryFn: async ({ signal }): Promise<VendorAppRead> => {
      const discovery = await api.getVendorAppDiscovery(connector.id, signal);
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

/** The deployment's callback addresses the client has to allow. */
export function RedirectUris({ uris }: { readonly uris: readonly string[] }): ReactNode {
  if (uris.length > 0) {
    return uris.map((uri) => (
      <CopyField
        key={uri}
        label="Redirect URL"
        value={uri}
        caption="Allow this address in the client's redirect settings."
        idPrefix="redirect-uri"
      />
    ));
  }
  return (
    <div className="tai-field">
      <span className="tai-field-label">Redirect URL</span>
      <p className="tai-muted" style={{ margin: 0 }}>
        Sign-in cannot start from this address. Ask your operator to add it to the redirect
        allow-list.
      </p>
    </div>
  );
}

/** What the read found: the redirect URLs to allow and the sign-in service. */
function FoundServices({
  found,
  issuer,
  onIssuer,
  error,
  disabled,
}: {
  readonly found: VendorAppRead;
  readonly issuer: string | null;
  readonly onIssuer: (issuer: string) => void;
  /** Why the service is asked for again. */
  readonly error: string | undefined;
  readonly disabled: boolean;
}): ReactNode {
  const { unlisted } = choiceOf(found);
  return (
    <>
      <RedirectUris uris={found.discovery.redirect_uris} />
      {unlisted !== null ? <UnlistedService issuer={unlisted} /> : null}
      <SignInServiceField
        listed={found.discovery.authorization_servers}
        issuer={issuer}
        onIssuer={onIssuer}
        error={error}
        disabled={disabled}
      />
    </>
  );
}

type RefusedField = 'client_secret' | 'token_endpoint_auth_method' | 'issuer';

/** The field a refused save is about, by the answer's data; `null` where it is of none shown. */
function refusedFieldOf(error: unknown): RefusedField | null {
  const field = refusedFieldFromError(error);
  switch (field) {
    case 'client_secret':
    case 'token_endpoint_auth_method':
    case 'issuer':
      return field;
    case null: {
      // A refusal of the service lists those the connector has.
      const body = error instanceof ApiError ? error.body : null;
      return typeof body === 'object' && body !== null && 'issuers' in body ? 'issuer' : null;
    }
    default:
      return null;
  }
}

/** The form of the client credentials, for the dialog or a step around it. */
export function ClientCredentialsForm({
  connector,
  saving,
  onSaving,
  end,
  cancelLabel,
  onSaved,
  onCancel,
}: {
  readonly connector: ListedConnector;
  readonly saving: boolean;
  readonly onSaving: (saving: boolean) => void;
  /** How the save's end is told. */
  readonly end: CredentialsSaveEnd;
  /** What leaving the form reads. */
  readonly cancelLabel?: string;
  readonly onSaved: () => void;
  readonly onCancel: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const read = useVendorAppRead(connector);
  useRegisterRefreshableRead(read);
  const [chosen, setChosen] = useState<string | null>(null);
  const [draft, setDraft] = useState<ClientDraft>(EMPTY_CLIENT);
  const [refused, setRefused] = useState<unknown>(null);
  const savedRef = useRef(false);

  const found = read.data ?? null;
  const issuer = chosen ?? (found === null ? null : choiceOf(found).preselected);
  const idMissing = clientIdMissing(draft);
  const refusedField = refusedFieldOf(refused);
  const refusalOf = (field: RefusedField): string | undefined =>
    refusedField === field ? errorMessage(refused) : undefined;

  const save = async (): Promise<void> => {
    setRefused(null);
    onSaving(true);
    try {
      const answer = api.setVendorApp(connector.id, { ...clientBodyOf(draft), issuer });
      void tellCredentialsSaveEnd(end, connector.display_name, answer);
      await answer;
      void readAgain(queryClient, connectorsKey);
      void readAgain(queryClient, vendorAppKey(connector.id));
      savedRef.current = true;
    } catch (error) {
      setRefused(error);
      throw error;
    } finally {
      onSaving(false);
    }
  };

  return (
    <DialogForm
      submitLabel="Save"
      pendingLabel="Saving"
      errorScope={CREDENTIALS_WRITE}
      failureShownInBody={(error) => refusedFieldOf(error) !== null}
      submitDisabled={issuer === null || idMissing}
      cancelLabel={cancelLabel}
      cancelDisabled={saving}
      onSubmit={save}
      onClose={() => {
        if (savedRef.current) onSaved();
        else onCancel();
      }}
    >
      <div className="tai-stack">
        <p style={{ margin: 0 }}>
          {`The client you registered at ${connector.display_name}'s sign-in service. Its secret is sent to that service alone.`}
        </p>
        {read.isPending ? <Spinner label="Looking up the sign-in…" /> : null}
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
            error={issuer === null && !idMissing ? CHOOSE_SERVICE : refusalOf('issuer')}
            disabled={saving}
          />
        ) : null}
        <ClientFields
          draft={draft}
          onChange={setDraft}
          refusals={{
            method: refusalOf('token_endpoint_auth_method'),
            secret: refusalOf('client_secret'),
          }}
          disabled={found === null || saving}
        />
      </div>
    </DialogForm>
  );
}

export function ClientCredentialsDialog({
  connector,
  end,
  onClose,
}: {
  /** A connector an installed plugin ships. */
  readonly connector: ListedConnector;
  /** How the save's end is told. */
  readonly end: CredentialsSaveEnd;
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
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <ClientCredentialsForm
        connector={connector}
        saving={saving}
        onSaving={setSaving}
        end={end}
        onSaved={close}
        onCancel={close}
      />
    </Dialog>
  );
}
