/**
 * How a connect or a reconnect the server refused ends on the Connections page: its dialog alone
 * says it while that is open; once the dialog is gone, cancelled or left with its view, the page's
 * line says it on the view the person is on.
 */
import { cancelDialog, heldWrite } from '@tai42/test-support';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { WHO_LABEL } from './install-and-connect-dialog';
import {
  agentKind,
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  installReceipt,
  kindsAnswer,
  listing,
  listingDetail,
  searchPage,
} from './test-utils';
import { renderRoutedPage } from './test-utils-page';

const REFUSAL = 'the store is away';

const keyWay = [
  {
    id: 'key',
    label: 'API key',
    kind: 'form' as const,
    fields: [{ key: 'key', label: 'Key', required: true, secret: true, target: 'header' as const }],
  },
];
const files = connector({ ways: keyWay });
const mail = connector({ id: 'acme_mail', display_name: 'Acme Mail', ways: keyWay });
const record = connection({ way: 'key', kind: 'form' });

type Overrides = Parameters<typeof renderRoutedPage>[0];

interface Start {
  readonly act: string;
  readonly route: 'startConnect' | 'reconnectConnection';
  readonly at: Parameters<typeof renderRoutedPage>[1];
  readonly leaveTo: Parameters<typeof renderRoutedPage>[1];
  readonly reads: Overrides;
  /** Open the act's dialog, up to its key field. */
  readonly open: () => Promise<void>;
  readonly submit: string;
  readonly said: string;
}

const pressButton = async (name: string): Promise<void> => {
  fireEvent.click(await screen.findByRole('button', { name }));
};

const connected: Overrides = {
  listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([files])),
  listConnections: vi.fn().mockResolvedValue(connectionsAnswer([record])),
  getConnection: vi.fn().mockResolvedValue(record),
};
const signIn: Overrides = {
  listAgentKinds: vi
    .fn()
    .mockResolvedValue(kindsAnswer([agentKind({ signin_connector: files.id })])),
};

const reconnect: Start = {
  act: 'reconnect',
  route: 'reconnectConnection',
  at: { connection: 'conn-1' },
  leaveTo: {},
  reads: connected,
  open: () => pressButton('Reconnect'),
  submit: 'Reconnect',
  said: `Could not reconnect ${files.display_name}: ${REFUSAL}`,
};
const connect: Start = {
  act: 'connect',
  route: 'startConnect',
  at: {},
  leaveTo: { connection: 'conn-1' },
  reads: { ...connected, listConnections: vi.fn().mockResolvedValue(connectionsAnswer([])) },
  open: () => pressButton(`Connect ${files.display_name}`),
  submit: 'Connect',
  said: `Could not connect ${files.display_name}: ${REFUSAL}`,
};

const STARTS: readonly Start[] = [
  connect,
  reconnect,
  {
    ...connect,
    act: 'sign-in',
    reads: { ...connect.reads, ...signIn },
    open: () => pressButton(`Sign in to ${files.display_name}`),
    submit: 'Sign in',
    said: `Could not sign in to ${files.display_name}: ${REFUSAL}`,
  },
  {
    ...reconnect,
    act: 'renewed sign-in',
    reads: { ...connected, ...signIn },
    open: () => pressButton('Sign in again'),
    submit: 'Sign in',
    said: `Could not sign in again to ${files.display_name}: ${REFUSAL}`,
  },
  {
    act: 'connect of Install and connect',
    route: 'startConnect',
    at: {},
    leaveTo: { connection: 'conn-1' },
    reads: {
      ...connected,
      listConnectors: vi.fn(),
      searchMarketplace: vi.fn().mockResolvedValue(searchPage([listing()])),
      getMarketplacePlugin: vi
        .fn()
        .mockResolvedValue(
          listingDetail([{ kind: 'mcp-server', name: 'acme_mail', connector: 'acme_mail' }]),
        ),
      previewMarketplaceInstall: vi.fn().mockResolvedValue({
        ref: 'acme/mail',
        version: '1.0.0',
        items: [],
        collisions: [],
        public_routes: [],
        new_public_routes: [],
        requires_public_acceptance: false,
        required_env: [],
        missing_env: [],
        delivery: 'package',
      }),
      installMarketplacePlugin: vi.fn().mockResolvedValue(installReceipt()),
    },
    open: async () => {
      await pressButton('Install and connect Acme Mail');
      const dialog = within(await screen.findByRole('dialog'));
      fireEvent.click(await dialog.findByRole('button', { name: /^Install/ }));
      await dialog.findByRole('radiogroup', { name: WHO_LABEL });
      fireEvent.click(dialog.getByRole('button', { name: 'Continue' }));
    },
    submit: 'Connect',
    said: `Could not connect Acme Mail: ${REFUSAL}`,
  },
];

/** The page with `start`'s request in flight from its open dialog. */
async function startOn({ route, at, reads, open, submit }: Start) {
  const held = heldWrite();
  const installs = 'installMarketplacePlugin' in reads;
  const page = renderRoutedPage(
    {
      ...reads,
      ...(installs
        ? {
            listConnectors: vi
              .fn()
              .mockResolvedValueOnce(connectorsAnswer([]))
              .mockResolvedValue(connectorsAnswer([mail])),
          }
        : {}),
      [route]: held.write,
    },
    at,
  );
  await open();
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(await within(dialog).findByLabelText('Key *'), { target: { value: 'k' } });
  fireEvent.click(within(dialog).getByRole('button', { name: submit }));
  await waitFor(() => {
    expect(held.write).toHaveBeenCalledOnce();
  });
  return { ...page, dialog, refuse: () => held.refuse(new Error(REFUSAL)) };
}

describe('a refused connect or reconnect', () => {
  it.each(STARTS)(
    "says a refused $act on the page's line once its dialog was cancelled",
    async (start) => {
      const { dialog, refuse } = await startOn(start);
      await cancelDialog(dialog);
      await refuse();
      expect(await screen.findAllByText(start.said)).toHaveLength(1);
    },
  );

  it.each(STARTS)('says a refused $act on the view the person left to', async (start) => {
    const { visit, refuse } = await startOn(start);
    visit(start.leaveTo ?? {});
    await refuse();
    expect(await screen.findAllByText(start.said)).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each(STARTS)('leaves a refused $act to its dialog while that is open', async (start) => {
    const { dialog, refuse } = await startOn(start);
    await refuse();
    expect(await within(dialog).findByText(new RegExp(REFUSAL))).toBeInTheDocument();
    expect(screen.getAllByText(new RegExp(REFUSAL))).toHaveLength(1);
  });
});
