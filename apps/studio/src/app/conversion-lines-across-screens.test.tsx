/**
 * A place's conversion lines are set on the Media formats page and sent back by the place's own
 * form. The real pages stand one after the other over one query client, the way the shell mounts
 * them, and a stub client keeps the lines as the server would: a form opened after the lines were
 * set saves the new ones, never those of the copy read before.
 */
import {
  type AgentTemplate,
  type AgentTemplateBody,
  type ApiClient,
  type ConversationRouteCreate,
  type ConversationRouteView,
  type ConversionLine,
  type MeProjection,
  servedConstants,
} from '@tai42/api-client';
import { AgentsPage, appsTab } from '@tai42/feature-agents';
import { ConversationsPage } from '@tai42/feature-conversations';
import { MediaFormatsPage } from '@tai42/feature-media-formats';
import {
  DeletePublicationDialog,
  NewPublicationDialog,
  PublicationPage,
} from '@tai42/feature-publishing';
import { sessionsTab } from '@tai42/feature-sessions';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  NavigationProvider,
  SystemKindsProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { pickOption, refusalReaders, settleReads } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const SESSION_KEY = 'tai-studio.apiKey';

const PROJECTION: MeProjection = {
  access_control_enabled: true,
  user_id: 'u-test',
  owner_user_id: null,
  principal: null,
  admin: true,
  public_resource_id: 'public',
  scopes: ['*'],
  routes: [],
  route_patterns: [],
  sub_mcp: [],
  tools: [],
  mintable: false,
};

const PDF_TO_TEXT: ConversionLine = { from_format: 'application/pdf', to_format: 'text/plain' };

const TEMPLATE: AgentTemplate = {
  name: 'writer',
  kind: 'claude-code',
  version: 2,
  instructions: 'Write the notes.',
  environment: { image: null, packages: null },
  skills: [],
  kind_folders: [],
  tools: null,
  retry: 'never_reached',
  sandbox_profile: null,
  keep_running: false,
  retention_seconds: null,
  kind_settings: {},
  conversions: [],
  owner: 'u-test',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  transferred_at: null,
  transferred_by: null,
};

const ROUTE: ConversationRouteView = {
  route_name: 'chat',
  door: 'channel:whatsapp',
  owner: 'u-test',
  visibility: 'private',
  shared_with: null,
  enabled: true,
  transferred_at: null,
  transferred_by: null,
  target_kind: 'agent',
  target_name: 'writer',
  retry: 'never_reached',
  start_expr: null,
  reply_expr: null,
  cancel_expr: null,
  resume_expr: null,
  extras_expr: null,
  initial_mode: 'agent',
  runs_as: 'svc-chat',
  our_identity: '+15550000000',
  connection: null,
  connection_id: null,
  callback_url: null,
  turns_per_hour_override: null,
  answer_retention_ttl_seconds: null,
  sync_wait_max_seconds: null,
  working_signal_max_seconds: null,
  max_outbound_chunks: null,
  pair_code_ttl_seconds: null,
  owed_greeting_ttl_seconds: null,
  reply_texts: null,
  runs_as_fingerprint: 'fp-1',
  locale: null,
  overlap: { running: 'continue', deliver: 'one', settle_seconds: 0 },
  conversions: [],
};

/** A server holding the lines of one place, whose record a form opens on. */
function placeServer(kind: 'routes' | 'agents', name: string) {
  let lines: ConversionLine[] = [];
  let answering: Promise<unknown> = Promise.resolve();
  const record = async <T,>(read: (conversions: ConversionLine[]) => T): Promise<T> => {
    await answering;
    return read(lines);
  };
  const row = () => ({
    kind,
    name,
    owner: 'u-test',
    owner_display_name: 'Alice',
    conversions: lines.map((line) => ({ ...line, tool: 'acme_ocr', loaded: true })),
    editable: true,
    target: kind === 'routes' ? 'agent' : null,
  });
  const saveAgentVersion = vi.fn((_name: string, _body: AgentTemplateBody) =>
    record((conversions) => ({ ...TEMPLATE, conversions })),
  );
  const createOrReplaceConversationRoute = vi.fn((_body: ConversationRouteCreate) =>
    Promise.resolve({ created: false, route_name: name, route: ROUTE, callback_secret: null }),
  );
  const client = {
    ...refusalReaders,
    constants: servedConstants,
    getMe: () => Promise.resolve(PROJECTION),
    getSystemKinds: () => Promise.resolve([]),
    // The Media formats page.
    listMediaFormats: () =>
      Promise.resolve({
        items: [
          { format: 'application/pdf', label: 'PDF', kind: 'document' },
          { format: 'text/plain', label: 'Text', kind: 'document' },
        ],
      }),
    listMediaConversions: () =>
      Promise.resolve({
        items: [
          {
            ...PDF_TO_TEXT,
            owner: null,
            tool: 'acme_ocr',
            file_argument: 'url',
            is_default: true,
            declared_by: 'platform',
            declared_at: '2026-12-01T10:00:00Z',
            loaded: true,
            in_reach: true,
          },
        ],
      }),
    listConversionPlaces: () => Promise.resolve({ items: [row()] }),
    setPlaceConversions: (
      _kind: string,
      _name: string,
      body: { conversions: ConversionLine[] },
    ) => {
      lines = body.conversions;
      return Promise.resolve(row());
    },
    // The agent's editor.
    getAgent: () => record((conversions) => ({ ...TEMPLATE, conversions })),
    listAgentVersions: () => Promise.resolve([]),
    getAgentDefaults: () => Promise.resolve({ tools: [], instructions: '' }),
    listAgentKinds: () =>
      Promise.resolve({
        items: [
          {
            name: 'claude-code',
            description: 'A coding agent.',
            capabilities: { custom_image: false, images: false, structured_output: false },
            kind_settings_schema: {},
            skills_path: '.claude/skills',
            signin_connector: null,
          },
        ],
        total: 1,
      }),
    listSandboxProfiles: () => Promise.resolve({ items: [], total: 0 }),
    listSkills: () => Promise.resolve([]),
    listStorageResources: () => Promise.resolve({ resources: [] }),
    listToolMeta: () => Promise.resolve({ folders: [], meta: [] }),
    saveAgentVersion,
    // The routes and the route's form.
    listConversationRoutes: () =>
      record((conversions) => ({ items: [{ ...ROUTE, conversions }], total: 1 })),
    listAgents: () => Promise.resolve({ items: [], total: 0 }),
    listTools: () => Promise.resolve([]),
    listToolTags: () => Promise.resolve([]),
    listChannels: () =>
      Promise.resolve({
        channels: [{ name: 'whatsapp', connector_id: null, identity_hint: null }],
      }),
    listTokensPayload: () => Promise.resolve([]),
    createOrReplaceConversationRoute,
  } as unknown as ApiClient;
  return {
    client,
    saveAgentVersion,
    createOrReplaceConversationRoute,
    /** The record's reads wait from now on, until what this returns is called. */
    holdRecord: (): (() => Promise<void>) => {
      const held = deferred<undefined>();
      answering = held.promise;
      return async () => {
        held.resolve(undefined);
        await settleReads();
      };
    },
  };
}

/** Shows `first`; what it returns shows another screen in its place, over the same cache. */
function showScreens(client: ApiClient, first: ReactElement): (next: ReactElement) => void {
  globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const navigation = {
    navigate: vi.fn(),
    resolvePath: () => '/x',
    navigatePlugin: vi.fn(),
    resolvePluginPath: () => '/x',
  };
  const wrapper = ({ children }: { readonly children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={client}>
          <SystemKindsProvider>
            <CapabilityProvider>
              <ThemeProvider>
                <NavigationProvider value={navigation}>{children}</NavigationProvider>
              </ThemeProvider>
            </CapabilityProvider>
          </SystemKindsProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  return render(first, { wrapper }).rerender;
}

/** On the Media formats page, have the place convert PDF to Text. */
async function convertPdf(user: UserEvent, name: string): Promise<void> {
  await user.click(await screen.findByRole('button', { name: `Edit ${name}` }));
  await user.click(await screen.findByRole('button', { name: 'Add line' }));
  await pickOption(user, 'Line 1, from', 'PDF');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

afterEach(() => {
  globalThis.sessionStorage.removeItem(SESSION_KEY);
  globalThis.localStorage.clear();
});

describe('the conversion lines of a place across screens', () => {
  it("are kept by a save of the agent's editor opened after they were set", async () => {
    const user = userEvent.setup({ delay: null });
    const server = placeServer('agents', 'writer');
    const apps = appsTab({ NewPublicationDialog, DeletePublicationDialog, PublicationPage });
    const editor = <AgentsPage search={{ agent: 'writer' }} sessions={sessionsTab} apps={apps} />;
    const show = showScreens(server.client, editor);
    await screen.findByRole('button', { name: 'Save as v3' });
    show(<MediaFormatsPage search={{}} />);
    await convertPdf(user, 'writer');

    const answer = server.holdRecord();
    show(editor);
    await settleReads();
    expect(screen.queryByRole('button', { name: 'Save as v3' })).toBeNull();
    await act(answer);
    const save = await screen.findByRole('button', { name: 'Save as v3' });
    await waitFor(() => {
      expect(save).toBeEnabled();
    });
    await user.click(save);

    await waitFor(() => {
      expect(server.saveAgentVersion).toHaveBeenCalledTimes(1);
    });
    expect(server.saveAgentVersion.mock.calls[0]?.[1].conversions).toEqual([PDF_TO_TEXT]);
  });

  it("are kept by a save of the route's form opened after they were set", async () => {
    const user = userEvent.setup({ delay: null });
    const server = placeServer('routes', 'chat');
    const routes = <ConversationsPage search={{}} />;
    const show = showScreens(server.client, routes);
    await screen.findByRole('button', { name: 'Edit route chat' });
    show(<MediaFormatsPage search={{}} />);
    await convertPdf(user, 'chat');

    const answer = server.holdRecord();
    show(routes);
    await settleReads();
    expect(screen.queryByRole('button', { name: 'Edit route chat' })).toBeNull();
    await act(answer);
    await user.click(await screen.findByRole('button', { name: 'Edit route chat' }));
    await user.click(await screen.findByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(server.createOrReplaceConversationRoute).toHaveBeenCalledTimes(1);
    });
    expect(server.createOrReplaceConversationRoute.mock.calls[0]?.[0].conversions).toEqual([
      PDF_TO_TEXT,
    ]);
  });
});
