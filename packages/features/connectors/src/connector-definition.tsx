/**
 * What a custom connector is made of, by its type's field labels: every value is its maker's,
 * and the connectors and variables it names are used as that person.
 */
import type {
  ConnectorDefinition,
  ConnectorDefinitionField,
  DefinitionConnector,
  DefinitionVariable,
} from '@tai42/api-client';
import { AppLink, Badge, CodeBlock } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

type DefinitionValue = ConnectorDefinition[string];

const PLAIN_LIST = { listStyle: 'none', margin: 0, padding: 0 } as const;

/** Whose a named thing is, where it is not the connector owner's. */
function theirs(owner: string | null, connectorOwner: string): string {
  return owner === null || owner === connectorOwner ? '' : ` (${owner}'s)`;
}

function NamedConnector({
  entry: { id, display_name: name, owner_display_name: owner },
  connectorOwner,
}: {
  readonly entry: DefinitionConnector;
  readonly connectorOwner: string;
}): ReactNode {
  if (name === null) return <code className="tai-mono">{id}</code>;
  return (
    <>
      <AppLink to="connectors" search={{ connector: id }}>
        {name}
      </AppLink>{' '}
      <code className="tai-mono">{id}</code>
      {theirs(owner, connectorOwner)}
    </>
  );
}

function NamedVariable({
  entry: { name, secret, owner_display_name: owner },
  connectorOwner,
}: {
  readonly entry: DefinitionVariable;
  readonly connectorOwner: string;
}): ReactNode {
  return (
    <>
      <code className="tai-mono">{name}</code>
      {secret === true ? (
        <>
          {' '}
          <Badge>Secret</Badge>
        </>
      ) : null}
      {theirs(owner, connectorOwner)}
    </>
  );
}

function Entry({
  entry,
  connectorOwner,
}: {
  readonly entry: string | DefinitionConnector | DefinitionVariable;
  readonly connectorOwner: string;
}): ReactNode {
  if (typeof entry === 'string') return entry;
  return 'id' in entry ? (
    <NamedConnector entry={entry} connectorOwner={connectorOwner} />
  ) : (
    <NamedVariable entry={entry} connectorOwner={connectorOwner} />
  );
}

function isEmpty(value: DefinitionValue | undefined): boolean {
  if (value === undefined || value === '') return true;
  return typeof value !== 'string' && Object.keys(value).length === 0;
}

function FieldValue({
  field,
  value,
  owner,
}: {
  readonly field: ConnectorDefinitionField;
  readonly value: DefinitionValue;
  readonly owner: string;
}): ReactNode {
  if (typeof value === 'string') {
    return field.kind === 'code' ? (
      <CodeBlock code={value} language={field.language ?? undefined} />
    ) : (
      value
    );
  }
  const entries = Array.isArray(value)
    ? value
    : Object.entries(value).map(([key, held]) => `${key}: ${held}`);
  return (
    <ul style={PLAIN_LIST}>
      {entries.map((entry, index) => (
        <li key={index}>
          <Entry entry={entry} connectorOwner={owner} />
        </li>
      ))}
    </ul>
  );
}

/** The line over the entries a field names: as whom the connector's calls use them. */
function leadOf({ kind }: ConnectorDefinitionField, owner: string): string | null {
  switch (kind) {
    case 'connectors':
      return `Calls use ${owner}'s own accounts at these.`;
    case 'variables':
      return `Calls read these as ${owner}'s values.`;
    default:
      return null;
  }
}

export function DefinitionFieldValue({
  field,
  definition,
  owner,
}: {
  readonly field: ConnectorDefinitionField;
  readonly definition: ConnectorDefinition;
  /** The connector's owner, by their name. */
  readonly owner: string;
}): ReactNode {
  const value = definition[field.field];
  if (value === undefined || isEmpty(value)) return 'None';
  const lead = leadOf(field, owner);
  return (
    <>
      {lead !== null ? <p style={{ margin: 0 }}>{lead}</p> : null}
      <FieldValue field={field} value={value} owner={owner} />
    </>
  );
}
