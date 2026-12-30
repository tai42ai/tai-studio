/** What a connector is and whose: a custom one's definition, credential and reach, or a plugin's item. */
import { apiRoutes, type ConnectorDetail, type ConnectorTypeView } from '@tai42/api-client';
import {
  Button,
  coversOwnerAct,
  Skeleton,
  useCapabilities,
  usePrincipalsRead,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { RedirectUris } from './client-credentials-dialog';
import { DefinitionFieldValue } from './connector-definition';
import { DetailCard } from './detail-card';
import { FactList, FactRow } from './fact-list';
import { ReadFailure } from './read-failure';
import { type CustomConnector, isCustom, typeOf } from './services';
import type { ConnectionsReads } from './use-connections-reads';

type CustomDetail = ConnectorDetail & CustomConnector;

/** The names of the people a connector is shared with; their ids where the session may not read names. */
function NamedReach({ ids }: { readonly ids: readonly string[] }): ReactNode {
  const { data } = usePrincipalsRead();
  const names = new Map(data?.map(({ user_id: id, display_name: name }) => [id, name]));
  return ids.map((id) => names.get(id) ?? id).join(', ');
}

function Reach({ sharedWith }: { readonly sharedWith: readonly string[] | '*' | null }): ReactNode {
  if (sharedWith === '*') return 'Everyone';
  if (sharedWith === null) return 'Only you';
  return <NamedReach ids={sharedWith} />;
}

function Credential({
  connector: { credential, client_credentials: client },
}: {
  readonly connector: ConnectorDetail;
}): ReactNode {
  if (credential === null || credential.kind === 'none') return 'No credential';
  if (credential.kind === 'oauth') {
    return (
      <>
        <div>{`Sign in at ${credential.issuer}`}</div>
        <div>{`Client credentials: ${client ?? 'not set'}`}</div>
      </>
    );
  }
  return credential.fields.map(({ name, label, secret, required, prefix }) => (
    <div key={name}>
      {[
        label,
        name,
        secret ? 'secret' : 'plain',
        required ? 'required' : 'optional',
        ...(prefix === '' ? [] : [prefix]),
      ].join(' · ')}
    </div>
  ));
}

/** What the maker does about the client of a sign-in: sets it, and registers the redirect URLs. */
function MakersClient({
  connector,
  reads,
  onEdit,
}: {
  readonly connector: CustomDetail;
  readonly reads: ConnectionsReads;
  readonly onEdit: ((connector: CustomConnector) => void) | null;
}): ReactNode {
  return (
    <>
      {onEdit !== null ? (
        <div>
          <Button
            onClick={() => {
              onEdit(connector);
            }}
          >
            Set them…
          </Button>
        </div>
      ) : null}
      {reads.redirectUris.status === 'ready' ? (
        <RedirectUris uris={reads.redirectUris.data} />
      ) : null}
    </>
  );
}

function DefinitionRows({
  connector,
  type,
}: {
  readonly connector: CustomDetail;
  readonly type: ConnectorTypeView;
}): ReactNode {
  const { definition, source } = connector;
  if (definition === null) return null;
  return type.definition.map((field) => (
    <FactRow key={field.field} label={field.label}>
      <DefinitionFieldValue
        field={field}
        definition={definition}
        owner={source.owner_display_name}
      />
    </FactRow>
  ));
}

/** What a connection of it takes and how long it lasts unused, as whom its servers run, and whose reach it is in. */
function TermsFacts({
  connector,
  runsAs,
}: {
  readonly connector: CustomDetail;
  /** Whether its type may run as a key. */
  readonly runsAs: boolean;
}): ReactNode {
  const { source } = connector;
  return (
    <FactList>
      <FactRow label="Credential">
        <Credential connector={connector} />
      </FactRow>
      {source.sandbox_profile !== null ? (
        <FactRow label="Sandbox profile">{source.sandbox_profile}</FactRow>
      ) : null}
      {runsAs ? <FactRow label="Runs as">{source.runs_as ?? 'None'}</FactRow> : null}
      {source.session_ttl_seconds !== null ? (
        <FactRow label="Session life">{`${String(source.session_ttl_seconds)} seconds`}</FactRow>
      ) : null}
      <FactRow label="Reach">
        <Reach sharedWith={source.shared_with} />
      </FactRow>
      <FactRow label="Owner">{source.owner_display_name}</FactRow>
    </FactList>
  );
}

function CustomAbout({
  connector,
  reads,
  onEdit,
}: {
  readonly connector: CustomDetail;
  readonly reads: ConnectionsReads;
  readonly onEdit: ((connector: CustomConnector) => void) | null;
}): ReactNode {
  const { state } = useCapabilities();
  const { source, name } = connector;
  const type = reads.types.status === 'ready' ? typeOf(connector, reads.types.data) : null;
  const about = connector.lines?.about ?? null;
  const mayEdit = coversOwnerAct(state, source.owner, apiRoutes.put_api_connectors_connector_id);
  return (
    <>
      <FactList>
        <FactRow label="Type">{type?.label ?? source.type}</FactRow>
        <FactRow label="Name">
          <div>{name}</div>
          <div className="tai-muted">{`Tools are named ${name}__<tool>.`}</div>
        </FactRow>
        {type !== null ? <DefinitionRows connector={connector} type={type} /> : null}
      </FactList>
      {reads.types.status === 'loading' ? <Skeleton height={64} /> : null}
      <ReadFailure lead="Could not load the connector types" state={reads.types} />
      <p className="tai-muted" style={{ margin: 0 }}>
        {"These values are the maker's and the same for everyone who connects."}
      </p>
      {about !== null ? <p style={{ margin: 0 }}>{about}</p> : null}
      <TermsFacts connector={connector} runsAs={type?.runs_as === 'optional'} />
      {connector.credential?.kind === 'oauth' && mayEdit ? (
        <MakersClient connector={connector} reads={reads} onEdit={onEdit} />
      ) : null}
    </>
  );
}

function PluginAbout({
  connector,
  source,
}: {
  readonly connector: ConnectorDetail;
  readonly source: Extract<ConnectorDetail['source'], { kind: 'marketplace' }>;
}): ReactNode {
  return (
    <FactList>
      <FactRow label="Plugin">{source.plugin}</FactRow>
      <FactRow label="Item">{source.item}</FactRow>
      {connector.sub_services.map(({ id, display_name: name, launch }) => (
        <FactRow key={id} label={name}>
          {launch.url === null ? launch.type : `${launch.type} · ${launch.url}`}
        </FactRow>
      ))}
    </FactList>
  );
}

function isCustomDetail(connector: ConnectorDetail): connector is CustomDetail {
  return isCustom(connector);
}

export function ConnectorAboutCard({
  connector,
  reads,
  onEdit,
}: {
  readonly connector: ConnectorDetail;
  readonly reads: ConnectionsReads;
  /** Opens the connector's edit; `null` offers none. */
  readonly onEdit: ((connector: CustomConnector) => void) | null;
}): ReactNode {
  return (
    <DetailCard title="About">
      {isCustomDetail(connector) ? (
        <CustomAbout connector={connector} reads={reads} onEdit={onEdit} />
      ) : connector.source.kind === 'marketplace' ? (
        <PluginAbout connector={connector} source={connector.source} />
      ) : null}
    </DetailCard>
  );
}
