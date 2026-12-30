/**
 * The States page's write line: a write refused after its dialog was cancelled, or after the
 * person left the view that would show it, is said under the header, whichever view they moved
 * to; a refusal still shown where it was sent stays there; the next act or another view ends the
 * line.
 */
import { ApiError, type StateSubjectRef } from '@tai42/api-client';
import type { RouteSearch } from '@tai42/studio-sdk';
import { heldWrite as heldAnswer, settleReads } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { StatesPage } from './StatesPage';
import {
  clickWhenInteractable,
  fileInput,
  heldWrite,
  lastFileInput,
  renderWithFullAccess,
  type StubApiClient,
  unsharedOwnership,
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
  attached_to_own: 0,
  attached_to_others: 0,
  delete_refusal: null,
  shipped_default: false,
  ...unsharedOwnership,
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
    ...unsharedOwnership,
  };
}

const ATTACHED = [
  {
    template: 'notes',
    path: [],
    parameters: {},
    declarations: {},
    attached: {
      owner: 'u-test',
      enabled: true,
      description: 'A notes fragment',
      reads: 'free',
      programs: [],
      declarations_schema: null,
      close_input_schema: null,
    },
  },
];

function pageClient(over: StubApiClient, attachments: readonly unknown[] = []): StubApiClient {
  return {
    listStates: vi.fn().mockResolvedValue([]),
    stateConsumers: vi.fn().mockResolvedValue([]),
    getState: vi.fn().mockResolvedValue(stateDetail(attachments)),
    getStateStats: vi.fn().mockResolvedValue({ records: 0 }),
    listStateTemplates: vi.fn().mockResolvedValue([TEMPLATE]),
    listStateAttachments: vi.fn().mockResolvedValue(attachments),
    checkStateAttach: vi
      .fn()
      .mockResolvedValue({ state: 'profile', template: 'notes', admitted: true }),
    getStateTemplate: vi.fn().mockResolvedValue({
      document: { ...TEMPLATE, reads: 'free', template_jq: null },
      jq: null,
    }),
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
function renderPage(
  initial: Search,
  client: StubApiClient,
): { go: (next: Search) => void; navigate: Mock } {
  let move: (next: Search) => void = () => undefined;
  function Hosted(): ReactNode {
    const [search, setSearch] = useState(initial);
    move = setSearch;
    return <StatesPage search={search} />;
  }
  const { navigate } = renderWithFullAccess(<Hosted />, { client });
  return {
    navigate,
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

async function startShare(opener: string): Promise<void> {
  await press(opener);
  await press('Share');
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
    said: 'Could not declare state newone: the store is locked',
  },
  {
    door: 'attach',
    method: 'attachStateTemplate',
    search: TEMPLATES,
    attachments: [],
    start: startAttach,
    said: 'Could not attach template notes to profile: the store is locked',
  },
  {
    door: 'edit declarations',
    method: 'patchStateAttachment',
    search: TEMPLATES,
    attachments: ATTACHED,
    start: startEdit,
    said: 'Could not edit declarations of notes on profile: the store is locked',
  },
  {
    door: 'discard',
    method: 'discardPendingSave',
    search: {},
    attachments: [],
    start: startDiscard,
    said: 'Could not discard pending save 17: the store is locked',
  },
  {
    door: 'share of a state',
    method: 'shareState',
    search: { state: 'profile' },
    attachments: [],
    start: () => startShare('Share state profile'),
    said: 'Could not share state profile: the store is locked',
  },
  {
    door: 'share of a template',
    method: 'shareStateTemplate',
    search: { template: 'notes' },
    attachments: [],
    start: () => startShare('Share state template notes'),
    said: 'Could not share state template notes: the store is locked',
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

/** A write whose view holds it until the answer, and the address that leaves that view. */
interface HeldDoor extends Door {
  readonly leaveTo: Search;
  readonly reads?: StubApiClient;
}

const DECLARATION: Search = { state: 'profile', tab: 'declaration' };
const RECORD: Search = {
  state: 'profile',
  subject: 'person:p-1',
  target: 'agent:assistant',
};
const RECORD_READS: StubApiClient = {
  getStateRecord: vi.fn().mockResolvedValue({
    state: 'profile',
    subject: { target_kind: 'agent', target_name: 'assistant', kind: 'person', key: 'p-1' },
    data: { tone: 'warm' },
    seq: 2,
    canonical_subject: {
      target_kind: 'agent',
      target_name: 'assistant',
      kind: 'person',
      key: 'p-1',
    },
    folded_from: [],
  }),
  listStateWrites: vi.fn().mockResolvedValue({ items: [], next_cursor: null }),
};

const STATE_FILE = new File([JSON.stringify({ kind: 'state', name: 'profile' })], 'profile.json');
const TEMPLATE_FILE = new File(
  [JSON.stringify({ kind: 'state-template', name: 'notes', schema: {} })],
  'notes.json',
);
const JQ_FILE = new File(['def f: .;'], 'notes.jq');

async function pressInDialog(name: string): Promise<void> {
  const dialog = within(await screen.findByRole('dialog'));
  await clickWhenInteractable(user, dialog.getByRole('button', { name }));
}

/** Confirm the replace of the stored template an upload clashed with. */
async function replaceFrom(input: (container: HTMLElement) => HTMLInputElement): Promise<void> {
  await user.upload(input(document.body), TEMPLATE_FILE);
  await pressInDialog('Replace template');
}

/** The stored template a clashing upload reads. */
const STORED: StubApiClient = {
  getStateTemplate: vi.fn().mockResolvedValue({ document: {}, jq: null }),
};

const DELETE_STATE: HeldDoor = {
  door: 'delete of a state',
  method: 'deleteState',
  search: DECLARATION,
  attachments: [],
  start: async () => {
    await press('Delete state');
    await pressInDialog('Delete');
  },
  leaveTo: { state: 'other' },
  said: 'Could not delete state profile: the store is away',
};

const HELD_DOORS: readonly HeldDoor[] = [
  DELETE_STATE,
  {
    door: 'detach',
    method: 'detachStateTemplate',
    search: TEMPLATES,
    attachments: ATTACHED,
    start: async () => {
      await press('Detach');
      await pressInDialog('Detach');
    },
    leaveTo: { state: 'profile', tab: 'consumers' },
    reads: { getStateTemplateReferees: vi.fn().mockResolvedValue({ holders: [] }) },
    said: 'Could not detach template notes from profile: the store is away',
  },
  {
    door: 'delete of a template',
    method: 'deleteStateTemplate',
    search: TEMPLATES,
    attachments: [],
    start: async () => {
      await press('Delete');
      await pressInDialog('Delete template');
    },
    leaveTo: { state: 'profile', tab: 'consumers' },
    said: 'Could not delete template notes: the store is away',
  },
  {
    door: 'replace from the catalog',
    method: 'putStateTemplate',
    search: TEMPLATES,
    attachments: [],
    start: async () => {
      await screen.findByTestId('template-upload-input');
      await replaceFrom(lastFileInput);
    },
    leaveTo: { state: 'profile', tab: 'consumers' },
    reads: STORED,
    said: 'Could not replace template notes: the store is away',
  },
  {
    door: 'replace from the states list',
    method: 'putStateTemplate',
    search: {},
    attachments: [],
    start: async () => {
      await screen.findByRole('button', { name: 'Upload' });
      await replaceFrom(fileInput);
    },
    leaveTo: RECORD,
    reads: { ...STORED, ...RECORD_READS },
    said: 'Could not replace template notes: the store is away',
  },
  {
    door: 'save of a record',
    method: 'putStateRecord',
    search: RECORD,
    attachments: [],
    start: async () => {
      await press('Edit');
      await press('Save');
    },
    leaveTo: { state: 'profile', tab: 'records' },
    reads: RECORD_READS,
    said: 'Could not save record person p-1 of profile: the store is away',
  },
  {
    door: 'erase of a record',
    method: 'deleteStateRecord',
    search: RECORD,
    attachments: [],
    start: async () => {
      await press('Erase');
      await pressInDialog('Erase');
    },
    leaveTo: { state: 'profile', tab: 'records' },
    reads: RECORD_READS,
    said: 'Could not erase record person p-1 of profile: the store is away',
  },
  {
    door: 'fold',
    method: 'foldStateRecord',
    search: RECORD,
    attachments: [],
    start: async () => {
      await screen.findByRole('button', { name: 'Erase' });
      await user.type(screen.getByLabelText('Key'), 'p-2');
      await press('Fold');
      await pressInDialog('Fold');
    },
    leaveTo: { state: 'profile', tab: 'records' },
    reads: RECORD_READS,
    said: 'Could not fold person p-1 into person p-2: the store is away',
  },
  {
    door: 'save of a declaration',
    method: 'putState',
    search: DECLARATION,
    attachments: [],
    start: async () => {
      await user.type(await screen.findByLabelText('Retention (days)'), '7');
      await press('Save');
    },
    leaveTo: { state: 'profile', tab: 'consumers' },
    said: 'Could not save the declaration of profile: the store is away',
  },
  {
    door: 'upload from the states list',
    method: 'putState',
    search: {},
    attachments: [],
    start: async () => {
      await screen.findByRole('button', { name: 'Upload' });
      await user.upload(fileInput(document.body), STATE_FILE);
    },
    leaveTo: RECORD,
    reads: RECORD_READS,
    said: 'Could not upload profile.json: the store is away',
  },
  {
    door: 'upload from the catalog',
    method: 'putStateTemplate',
    search: TEMPLATES,
    attachments: [],
    start: async () => {
      await user.upload(await screen.findByTestId('template-upload-input'), [
        TEMPLATE_FILE,
        JQ_FILE,
      ]);
    },
    leaveTo: { state: 'profile', tab: 'consumers' },
    said: 'Could not upload notes.json, notes.jq: the store is away',
  },
];

/** `door`'s held write; a replace's first upload clashes. */
function answerOf(door: string) {
  const held = heldAnswer();
  const sent = vi.fn().mockImplementation(held.write);
  if (door.startsWith('replace')) sent.mockRejectedValueOnce(new ApiError('exists', 409));
  return { held, sent };
}

/** Start `door`'s write on its view and wait until it is sent. */
async function startHeld({ door, method, search, attachments, start, reads }: HeldDoor) {
  const { sent, held } = answerOf(door);
  const page = renderPage(search, pageClient({ ...reads, [method]: sent }, attachments));
  await start();
  await waitFor(() => {
    expect(held.write).toHaveBeenCalledOnce();
  });
  return { ...held, ...page };
}

const AWAY = new ApiError('the store is away', 503);

describe('StatesPage: a write whose view the person left while it ran', () => {
  it.each(HELD_DOORS)('says a refused $door under the header', async (door) => {
    const { refuse, go } = await startHeld(door);
    go(door.leaveTo);
    await refuse(AWAY);
    expect(await screen.findByText(door.said)).toBeInTheDocument();
  });

  it.each(HELD_DOORS)(
    'leaves a refused $door where it was sent while that stands',
    async (door) => {
      const { refuse } = await startHeld(door);
      await refuse(AWAY);
      expect(await screen.findByText('the store is away')).toBeInTheDocument();
      expect(screen.queryByText(door.said)).toBeNull();
    },
  );

  it.each(HELD_DOORS)('ends an earlier line as a $door starts', async (door) => {
    const earlier = heldWrite();
    const { held, sent } = answerOf(door.door);
    renderPage(
      door.search,
      pageClient(
        { ...door.reads, [door.method]: sent, discardPendingSave: earlier.write },
        door.attachments,
      ),
    );
    await startDiscard();
    await waitFor(() => {
      expect(earlier.write).toHaveBeenCalledOnce();
    });
    await press('Cancel');
    await earlier.refuse();
    const line = doorOf('discard').said;
    await screen.findByText(line);
    await door.start();
    await waitFor(() => {
      expect(held.write).toHaveBeenCalledOnce();
    });
    expect(screen.queryByText(line)).toBeNull();
  });

  it('stays on the state opened since where the deleted one goes', async () => {
    const { land, go, navigate } = await startHeld(DELETE_STATE);
    go({ state: 'other' });
    await land({});
    expect(navigate).not.toHaveBeenCalled();
  });

  it('returns to the list from the state it deletes', async () => {
    const { land, navigate } = await startHeld(DELETE_STATE);
    await land({});
    expect(navigate.mock.calls).toEqual([['states', {}]]);
  });

  describe.each([
    {
      from: 'the states list',
      search: {},
      leaveTo: RECORD,
      pick: async () => {
        await screen.findByRole('button', { name: 'Upload' });
        await user.upload(fileInput(document.body), TEMPLATE_FILE);
      },
    },
    {
      from: 'the catalog',
      search: TEMPLATES,
      leaveTo: { state: 'profile', tab: 'consumers' } satisfies Search,
      pick: async () => {
        await user.upload(await screen.findByTestId('template-upload-input'), TEMPLATE_FILE);
      },
    },
  ])('a first template upload from $from that meets a stored name', ({ search, leaveTo, pick }) => {
    const line = 'Could not upload notes.json: A template named notes is already stored.';

    async function upload() {
      const held = heldAnswer();
      const page = renderPage(
        search,
        pageClient({ ...STORED, ...RECORD_READS, putStateTemplate: held.write }, []),
      );
      await pick();
      await waitFor(() => {
        expect(held.write).toHaveBeenCalledOnce();
      });
      return { ...page, clash: () => held.refuse(new ApiError('exists', 409)) };
    }

    it('is said under the header once its view is gone', async () => {
      const { go, clash } = await upload();
      go(leaveTo);
      await clash();
      expect(await screen.findAllByText(line)).toHaveLength(1);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('asks to replace while its view stands, and says nothing else', async () => {
      const { clash } = await upload();
      await clash();
      expect(await screen.findByRole('button', { name: 'Replace template' })).toBeInTheDocument();
      expect(screen.queryByText(line)).toBeNull();
    });
  });
});

/** The page of a state's record of the person `key`. */
const recordOf = (key: string): Search => ({ ...RECORD, subject: `person:${key}` });

const RECORD_DOORS = HELD_DOORS.filter(({ search }) => search === RECORD);

/** The page on record p-1, record p-2 read before it. */
async function renderRecords(over: StubApiClient = {}) {
  const getStateRecord = vi.fn().mockImplementation((_state: string, subject: StateSubjectRef) =>
    Promise.resolve({
      state: 'profile',
      subject,
      data: { owner: subject.key },
      seq: 1,
      canonical_subject: subject,
      folded_from: [],
    }),
  );
  const page = renderPage(
    recordOf('p-2'),
    pageClient({ ...RECORD_READS, getStateRecord, ...over }),
  );
  await screen.findByRole('button', { name: 'Edit' });
  page.go(recordOf('p-1'));
  await screen.findByRole('button', { name: 'Edit' });
  return {
    ...page,
    readsOf: (key: string) =>
      getStateRecord.mock.calls.filter(([, subject]) => (subject as StateSubjectRef).key === key)
        .length,
  };
}

describe("StatesPage: one record's page is that record's alone", () => {
  it.each(RECORD_DOORS)(
    'names the record a refused $door was sent for, on the page of another',
    async ({ method, start, said }) => {
      const held = heldAnswer();
      const { go } = await renderRecords({ [method]: held.write });
      await start();
      await waitFor(() => {
        expect(held.write).toHaveBeenCalledOnce();
      });
      go(recordOf('p-2'));
      await held.refuse(AWAY);
      expect(await screen.findAllByText(/the store is away/)).toHaveLength(1);
      expect(screen.getByText(said)).toBeInTheDocument();
    },
  );

  it('an open editor does not carry over to another record', async () => {
    const { go } = await renderRecords();
    await press('Edit');
    await screen.findByRole('button', { name: 'Save' });
    go(recordOf('p-2'));
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('an open Erase confirm does not carry over to another record', async () => {
    const { go } = await renderRecords();
    await press('Erase');
    await screen.findByRole('dialog');
    go(recordOf('p-2'));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('a save landed on the page of another record has its own read again, not that one', async () => {
    const held = heldAnswer();
    const { go, readsOf } = await renderRecords({ putStateRecord: held.write });
    await press('Edit');
    await press('Save');
    await waitFor(() => {
      expect(held.write).toHaveBeenCalledOnce();
    });
    go(recordOf('p-2'));
    await settleReads();
    const others = readsOf('p-2');
    await held.land({});
    expect(readsOf('p-2')).toBe(others);
    const before = readsOf('p-1');
    go(recordOf('p-1'));
    await waitFor(() => {
      expect(readsOf('p-1')).toBeGreaterThan(before);
    });
  });
});
