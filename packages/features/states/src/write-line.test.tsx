/**
 * The States page's write line: a write refused after its dialog was cancelled is said under
 * the header, whichever tab or row the person moved to; a refusal the dialog is still open for
 * stays in it; the next dialog or another view ends the line.
 */
import type { RouteSearch } from '@tai42/studio-sdk';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { StatesPage } from './StatesPage';
import {
  clickWhenInteractable,
  heldWrite,
  renderWithFullAccess,
  type StubApiClient,
} from './test-utils';

type Search = RouteSearch<'states'>;

const TEMPLATE = {
  kind: 'state-template',
  name: 'notes',
  description: 'A notes fragment',
  parameters: {},
  schema: { type: 'object' },
  regimes: [],
  declarations: null,
  trace: {},
  attached_to: 0,
  shipped_default: false,
};

const SAVE = {
  id: '17',
  status: 'failed',
  run_id: 'run-1',
  states: ['profile'],
  subjects: [],
  calls: [],
  attempts: 1,
  last_error: null,
  failed_phase: 'records',
  landed_status: null,
  created_at: '2026-01-02T00:00:00Z',
  failed_at: '2026-01-02T00:00:00Z',
};

function stateDetail(attachments: readonly unknown[]) {
  return {
    name: 'profile',
    description: '',
    schema: {},
    subject_kinds: ['person'],
    default_subject_kind: 'person',
    retention_days: null,
    effective_schema: {},
    regimes: [],
    attachments,
  };
}

const ATTACHED = [{ template: 'notes', path: [], parameters: {}, declarations: {} }];

function pageClient(over: StubApiClient, attachments: readonly unknown[] = []): StubApiClient {
  return {
    listStates: vi.fn().mockResolvedValue([]),
    stateConsumers: vi.fn().mockResolvedValue([]),
    getState: vi.fn().mockResolvedValue(stateDetail(attachments)),
    getStateStats: vi.fn().mockResolvedValue({ records: 0 }),
    listStateTemplates: vi.fn().mockResolvedValue([TEMPLATE]),
    getStorageInfo: vi.fn().mockResolvedValue({ present: false, provider: null, module: null }),
    listPendingSaves: vi.fn().mockImplementation(({ status }: { status: string }) =>
      Promise.resolve({
        items: status === 'parked' ? [] : [SAVE],
        next_cursor: null,
        outstanding: 1,
        failed: 1,
        awaiting_outcome: 0,
        parked: 0,
      }),
    ),
    ...over,
  };
}

/** The page as the shell hosts it: `go` moves its address. */
function renderPage(initial: Search, client: StubApiClient): { go: (next: Search) => void } {
  let move: (next: Search) => void = () => undefined;
  function Hosted(): ReactNode {
    const [search, setSearch] = useState(initial);
    move = setSearch;
    return <StatesPage search={search} />;
  }
  renderWithFullAccess(<Hosted />, { client });
  return {
    go: (next) => {
      act(() => {
        move(next);
      });
    },
  };
}

const user = userEvent.setup({ delay: null });

async function press(name: string): Promise<void> {
  const [button] = await screen.findAllByRole('button', { name });
  if (button === undefined) throw new Error(`no ${name} button`);
  await clickWhenInteractable(user, button);
}

async function startDeclare(): Promise<void> {
  await press('Declare state');
  await user.type(await screen.findByLabelText('Name'), 'newone');
  await user.type(screen.getByLabelText('Subject kinds'), 'person{Enter}');
  await press('Declare');
}

async function startAttach(): Promise<void> {
  await press('Attach template');
  const dialog = await screen.findByRole('dialog');
  await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
  await user.click(await screen.findByRole('option', { name: 'notes — A notes fragment' }));
  await press('Attach');
}

async function startEdit(): Promise<void> {
  await screen.findByRole('link', { name: 'Open template notes' });
  await press('Edit declarations');
  await press('Save changes');
}

async function startDiscard(): Promise<void> {
  await press('Discard');
  await press('Discard save');
}

interface Door {
  readonly door: string;
  readonly method: keyof StubApiClient;
  readonly search: Search;
  readonly attachments: readonly unknown[];
  readonly start: () => Promise<void>;
  readonly said: string;
}

const TEMPLATES: Search = { state: 'profile', tab: 'templates' };

const DOORS: readonly Door[] = [
  {
    door: 'declare',
    method: 'putState',
    search: {},
    attachments: [],
    start: startDeclare,
    said: "Could not declare state 'newone': the store is locked",
  },
  {
    door: 'attach',
    method: 'attachStateTemplate',
    search: TEMPLATES,
    attachments: [],
    start: startAttach,
    said: "Could not attach template 'notes' to 'profile': the store is locked",
  },
  {
    door: 'edit declarations',
    method: 'patchStateAttachment',
    search: TEMPLATES,
    attachments: ATTACHED,
    start: startEdit,
    said: "Could not edit declarations of 'notes' on 'profile': the store is locked",
  },
  {
    door: 'discard',
    method: 'discardPendingSave',
    search: {},
    attachments: [],
    start: startDiscard,
    said: 'Could not discard pending save 17: the store is locked',
  },
];

/** Start `door`'s write on its view and wait until it is sent. */
async function startOn({ method, search, attachments, start }: Door) {
  const held = heldWrite();
  const page = renderPage(search, pageClient({ [method]: held.write }, attachments));
  await start();
  await waitFor(() => {
    expect(held.write).toHaveBeenCalledOnce();
  });
  return { ...held, ...page };
}

function doorOf(name: string): Door {
  const door = DOORS.find((each) => each.door === name);
  if (door === undefined) throw new Error(`no door ${name}`);
  return door;
}

describe('StatesPage write line', () => {
  it.each(DOORS)('says a refused $door whose dialog was cancelled', async (door) => {
    const { refuse } = await startOn(door);
    await press('Cancel');
    await refuse();
    expect(await screen.findByRole('alert')).toHaveTextContent(door.said);
  });

  it.each(DOORS)('leaves a refused $door in its dialog while it is open', async (door) => {
    const { refuse } = await startOn(door);
    await refuse();
    expect(
      await within(screen.getByRole('dialog')).findByText('the store is locked'),
    ).toBeInTheDocument();
    expect(screen.queryByText(door.said)).toBeNull();
  });

  it('says the template a refused attach sent, whatever its dialog picks since', async () => {
    const held = heldWrite();
    renderPage(
      TEMPLATES,
      pageClient({
        attachStateTemplate: held.write,
        listStateTemplates: vi
          .fn()
          .mockResolvedValue([TEMPLATE, { ...TEMPLATE, name: 'tags', description: 'A tag list' }]),
      }),
    );
    await startAttach();
    await waitFor(() => {
      expect(held.write).toHaveBeenCalledOnce();
    });
    const picker = within(screen.getByRole('dialog')).getByLabelText('Template');
    await clickWhenInteractable(user, picker);
    await user.click(await screen.findByRole('option', { name: 'tags — A tag list' }));
    expect(picker).toHaveTextContent('tags');
    await press('Cancel');
    await held.refuse();
    expect(await screen.findByText(doorOf('attach').said)).toBeInTheDocument();
  });

  it('says a refused attach once the person moved to another tab', async () => {
    const door = doorOf('attach');
    const { refuse, go } = await startOn(door);
    await press('Cancel');
    go({ state: 'profile', tab: 'consumers' });
    await refuse();
    expect(await screen.findByText(door.said)).toBeInTheDocument();
  });

  it("says a refused discard once its save's row left the card", async () => {
    const door = doorOf('discard');
    const { refuse } = await startOn(door);
    await press('Cancel');
    await user.click(screen.getByRole('tab', { name: 'Parked (0)' }));
    await screen.findByText('No saves are held by a parked turn.');
    await refuse();
    expect(await screen.findByText(door.said)).toBeInTheDocument();
  });

  it('says the state a refused declare named, whatever its form reads since', async () => {
    const door = doorOf('declare');
    const { refuse } = await startOn(door);
    await user.type(screen.getByLabelText('Name'), '-edited');
    await press('Cancel');
    await refuse();
    expect(await screen.findByText(door.said)).toBeInTheDocument();
  });

  it.each(DOORS)('ends the line of a refused $door as its dialog opens again', async (door) => {
    const { refuse, write } = await startOn(door);
    await press('Cancel');
    await refuse();
    await screen.findByText(door.said);
    write.mockReturnValue(new Promise(() => undefined));
    await door.start();
    expect(screen.queryByText(door.said)).toBeNull();
  });

  it('ends the line as the person moves to another view', async () => {
    const door = doorOf('attach');
    const { refuse, go } = await startOn(door);
    await press('Cancel');
    await refuse();
    await screen.findByText(door.said);
    go({});
    expect(screen.queryByText(door.said)).toBeNull();
    go(door.search);
    await screen.findByTestId('state-detail');
    expect(screen.queryByText(door.said)).toBeNull();
  });
});
