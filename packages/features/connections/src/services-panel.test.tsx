/**
 * A service card's line and act: the item's description and "Connect", or, for a
 * connector an agent kind signs in through, the sign-in words naming its kinds; the
 * kinds' failed read said above the cards, which keep the generic words until it lands.
 */
import { ApiError } from '@tai42/api-client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ServicesPanel } from './services-panel';
import {
  agentKind,
  connector,
  connectorsAnswer,
  firstAnswerHeld,
  follows,
  fullProjection,
  kindsAnswer,
  makeClient,
  readsDelivered,
  renderWithProviders,
} from './test-utils';
import { useConnectionsReads } from './use-connections-reads';

const onConnect = vi.fn();

function Panel(): ReactNode {
  return (
    <ServicesPanel
      reads={useConnectionsReads()}
      mayConnect={() => true}
      onConnect={onConnect}
      offersOf={() => []}
      onInstall={vi.fn()}
    />
  );
}

const files = connector();
const mail = connector({ id: 'acme_mail', display_name: 'Acme Mail', description: '' });

async function renderPanel(listAgentKinds: () => Promise<ReturnType<typeof kindsAnswer>>) {
  renderWithProviders(<Panel />, {
    client: makeClient({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([files, mail])),
      listAgentKinds,
    }),
    projection: fullProjection(),
  });
  await screen.findByText('Acme Files');
  await readsDelivered();
}

function card(name: string): HTMLElement {
  const found = screen
    .getAllByRole('listitem')
    .find((item) => within(item).queryByText(name) !== null);
  if (found === undefined) throw new Error(`no card of ${name}`);
  return found;
}

function expectGeneric(): void {
  expect(within(card('Acme Files')).getByText('Files at Acme.')).toBeInTheDocument();
  expect(
    within(card('Acme Files')).getByRole('button', { name: 'Connect Acme Files' }),
  ).toHaveTextContent(/^Connect$/);
}

function expectSignIn(kinds: string): void {
  expect(
    within(card('Acme Files')).getByText(
      `Your sign-in for sessions of ${kinds}. Each session runs the agent as you.`,
    ),
  ).toBeInTheDocument();
  expect(
    within(card('Acme Files')).getByRole('button', { name: 'Sign in to Acme Files' }),
  ).toHaveTextContent(/^Sign in$/);
}

describe("a service card's words", () => {
  it('are the sign-in words for the connector a kind names, and the generic ones for another', async () => {
    await renderPanel(() => Promise.resolve(kindsAnswer([agentKind()])));
    expectSignIn('acme-agent');
    expect(screen.queryByText('Files at Acme.')).not.toBeInTheDocument();
    expect(
      within(card('Acme Mail')).getByRole('button', { name: 'Connect Acme Mail' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to Acme Files' }));
    expect(onConnect).toHaveBeenCalledExactlyOnceWith(files);
  });

  it('name both kinds that sign in through one connector', async () => {
    const kinds = [agentKind({ name: 'writer' }), agentKind({ name: 'reader' })];
    await renderPanel(() => Promise.resolve(kindsAnswer(kinds)));
    expectSignIn('writer and reader');
  });

  it('draw no line for a service without a description', async () => {
    await renderPanel(() => Promise.resolve(kindsAnswer([])));
    expectGeneric();
    expect(card('Acme Mail').querySelector('p')).toBeNull();
  });

  it('are the generic ones while the kinds load', async () => {
    const { read, release } = firstAnswerHeld(() => kindsAnswer([agentKind()]));
    await renderPanel(read);
    expectGeneric();
    await release();
    expectSignIn('acme-agent');
  });
});

describe("the kinds' opening read", () => {
  it("failing shows the server's text above the cards, generic until a Retry lands", async () => {
    const listAgentKinds = vi
      .fn()
      .mockRejectedValueOnce(new Error('kinds down'))
      .mockResolvedValue(kindsAnswer([agentKind()]));
    await renderPanel(listAgentKinds);
    const failure = screen.getByRole('alert');
    expect(failure).toHaveTextContent('Could not load the agent kinds: kinds down');
    expect(follows(failure, screen.getByRole('list', { name: 'Services' }))).toBe(true);
    expectGeneric();
    fireEvent.click(within(failure).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expectSignIn('acme-agent');
    expect(listAgentKinds).toHaveBeenCalledTimes(2);
  });

  it('refused shows no failure and keeps the generic words', async () => {
    await renderPanel(() => Promise.reject(new ApiError('forbidden', 403)));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expectGeneric();
  });
});
