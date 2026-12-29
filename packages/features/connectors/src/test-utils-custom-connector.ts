/** The types, the connectors' answer and the stored connectors the custom connector dialog's tests open on. */
import type { ConnectorCredential, ConnectorsResponse, ConnectorTypeView } from '@tai42/api-client';

import type { StoredConnector } from './custom-connector-draft';
import { connectorDetail, customSource } from './test-utils';

const NO_LINES = { about: null, connect: null };

type Field = ConnectorTypeView['definition'][number];

export function definitionField(facts: Pick<Field, 'field' | 'label' | 'kind'> & Partial<Field>) {
  return {
    language: null,
    required: false,
    help: '',
    example: null,
    ends_connections: false,
    starts: false,
    ...facts,
  };
}

/** A server by address: every credential kind, its fields sent as headers after a prefix. */
export function urlType(facts: Partial<ConnectorTypeView> = {}): ConnectorTypeView {
  return {
    id: 'by-url',
    label: 'Server by URL',
    description: 'A server you reach over https.',
    launch: 'http',
    session: 'connection',
    runs_as: 'none',
    lines: NO_LINES,
    listing: 'connect',
    definition: [
      definitionField({
        field: 'url',
        label: 'URL',
        kind: 'url',
        required: true,
        help: "The server's endpoint.",
        ends_connections: true,
      }),
      definitionField({ field: 'headers', label: 'Headers', kind: 'pairs' }),
    ],
    credential: { kinds: ['none', 'oauth', 'form'], field_name: '^[A-Za-z]+$', prefix: true },
    unavailable_reason: null,
    ...facts,
  };
}

/** A server the platform runs: no sign-in, no prefix. */
export function commandType(facts: Partial<ConnectorTypeView> = {}): ConnectorTypeView {
  return urlType({
    id: 'by-command',
    label: 'Server by command',
    description: 'A server the platform runs for you.',
    launch: 'sandbox',
    definition: [
      definitionField({ field: 'command', label: 'Command', kind: 'text', required: true }),
      definitionField({ field: 'args', label: 'Arguments', kind: 'lines' }),
    ],
    credential: { kinds: ['none', 'form'], field_name: '^[A-Z]+$', prefix: false },
    ...facts,
  });
}

export const WORD_COUNT = `def word_count(text: str) -> dict[str, int]:
    """Count the words of a text.

    Args:
        text: The text to count.
    """
    return {"words": len(text.split())}
`;

/** Code the platform runs in its owner's sandbox: a field of each kind it is written with. */
export function codeType(facts: Partial<ConnectorTypeView> = {}): ConnectorTypeView {
  return commandType({
    id: 'code-python',
    label: 'Code tool (Python)',
    description:
      'Python functions you write here. The platform runs them in your sandbox with your own accounts and serves them to agents as tools.',
    session: 'owner',
    listing: 'write',
    runs_as: 'optional',
    lines: {
      about: "Runs in <owner display name>'s sandbox, whoever calls it.",
      connect: "This tool is <owner display name>'s code.",
    },
    definition: [
      definitionField({
        field: 'code',
        label: 'Code',
        kind: 'code',
        language: 'python',
        required: true,
        starts: true,
        help: 'Every top-level function whose name does not start with _ becomes a tool: its type hints are the input, its docstring the description, its return hint the result. Tools are served as <connector name>__<function>.',
        example: WORD_COUNT,
      }),
      definitionField({
        field: 'packages',
        label: 'Packages',
        kind: 'lines',
        starts: true,
        help: 'One per line, pinned: httpx==0.28.1. Saving fixes every version they need; your sandbox fetches them at the first start.',
      }),
      definitionField({
        field: 'connections',
        label: 'Connections',
        kind: 'connectors',
        starts: true,
        help: 'Your own account at each is given to your code on every call, whoever calls; nobody else\'s ever is. Read it as connections["<connector id>"].',
      }),
      definitionField({
        field: 'variables',
        label: 'Variables',
        kind: 'variables',
        help: 'Variables you may use, given to your code on every call, whoever calls; a caller\'s never are. Read one as variables["<name>"].',
      }),
    ],
    credential: { kinds: ['none'], field_name: null, prefix: false },
    ...facts,
  });
}

/** A code tool as its owner reads it, with what it names. */
export function storedCodeTool(facts: Partial<StoredConnector> = {}): StoredConnector {
  return storedConnector({
    name: 'word_count',
    display_name: 'Word count',
    source: customSource({ type: 'code-python' }),
    ways: [
      {
        id: 'connect',
        label: 'Connect',
        kind: 'none',
        fields: [],
        issuer: null,
        automatic_client: null,
      },
    ],
    definition: {
      code: WORD_COUNT,
      packages: ['httpx==0.28.1'],
      connections: [{ id: 'mail', display_name: 'Acme Mail', owner_display_name: 'Alice' }],
      variables: [
        { name: 'API_KEY', secret: true, owner_display_name: 'Alice' },
        { name: 'REGION', secret: false, owner_display_name: 'Bob' },
      ],
    },
    credential: { kind: 'none', client: null },
    lines: {
      about: "Runs in Alice's sandbox, whoever calls it.",
      connect: "This tool is Alice's code.",
    },
    ...facts,
  });
}

export function offered(
  types: ConnectorTypeView[],
  connectors: ConnectorsResponse['connectors'] = [],
): ConnectorsResponse {
  return {
    connectors,
    types,
    categories: [
      { id: 'dev', display_name: 'Development', sort_order: 1 },
      { id: 'other', display_name: 'Other', sort_order: 2 },
    ],
    redirect_uris: ['https://studio.example/callback'],
  };
}

export const SOURCE = customSource({ type: 'by-url' });

export const BEARER_CREDENTIAL: ConnectorCredential = {
  kind: 'form',
  fields: [
    { name: 'Authorization', label: 'API key', prefix: 'Bearer ', secret: true, required: true },
  ],
  client: null,
};

/** `acme_tools`, its owner's: a server by address each person gives a key to. */
export function storedConnector(facts: Partial<StoredConnector> = {}): StoredConnector {
  return {
    ...connectorDetail({
      id: 'cc-1',
      name: 'acme_tools',
      display_name: 'Acme Tools',
      description: 'Tools at Acme.',
      noun: { one: 'connection', many: 'connections' },
      ways: [{ id: 'credentials', label: 'Enter credentials', kind: 'form', fields: [] }],
      others_connected: 0,
    }),
    source: SOURCE,
    definition: { url: 'https://acme.example/mcp', headers: { 'X-Team': 'blue' } },
    credential: BEARER_CREDENTIAL,
    ...facts,
  };
}

export const OAUTH_CREDENTIAL: Extract<ConnectorCredential, { kind: 'oauth' }> = {
  kind: 'oauth',
  issuer: 'https://login.acme.example',
  resource: 'https://acme.example/mcp',
  scopes: [],
  registration_published: true,
  client_document_accepted: false,
  client: null,
};
