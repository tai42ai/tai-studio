/**
 * The record page: a malformed link prompts a repair; a missing document offers Create
 * through the schema form (never a blind PUT {}); an existing document edits and saves;
 * Erase is the delete door behind a danger confirm; Fold merges into another subject behind
 * a danger confirm; the Writes card pages the audit trail. Also the subject-param codec (split
 * on the first colon, URL-decoded).
 */
import { ApiError, type StateDetail } from '@tai42/api-client';
import { unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { formatSubjectParam, parseSubjectRef } from './record-subject';
import { RecordPage } from './RecordPage';
import {
  clickWhenInteractable,
  expectCancelHeld,
  expectInScrollRegion,
  heldWrite,
  renderWithFullAccess,
  type StubApiClient,
  unsharedOwnership,
} from './test-utils';

const subject = { target_kind: 'agent', target_name: 'assistant', kind: 'person', key: 'p-1' };

function detail(): StateDetail {
  return {
    name: 'profile',
    description: '',
    schema: {},
    subject_kinds: ['person', 'thread'],
    default_subject_kind: 'person',
    retention_days: null,
    // An empty schema is not representable, so the editor uses the JSON textarea.
    effective_schema: {},
    regimes: [],
    attachments: [],
    updated_at: null,
    ...unsharedOwnership,
  };
}

function record(data: Record<string, unknown>) {
  return { state: 'profile', subject, data, seq: 2, canonical_subject: subject, folded_from: [] };
}

function writeRow(seq: number, at: string, paths: string[][]) {
  return {
    seq,
    at,
    origin: {
      door: 'api:states',
      consumer: null,
      meta: null,
      run_id: null,
      actor: null,
      turn_id: null,
      inbound_id: null,
      op_id: null,
    },
    paths,
  };
}

function client(over: Partial<StubApiClient> = {}): StubApiClient {
  return {
    getState: vi.fn().mockResolvedValue(detail()),
    getStateRecord: vi.fn().mockResolvedValue(record({ tone: 'warm' })),
    listStateWrites: vi.fn().mockResolvedValue({ items: [], next_cursor: null }),
    ...over,
  };
}

describe('subject-param codec', () => {
  it('splits on the first colon and URL-decodes the tail', () => {
    const ref = parseSubjectRef('person:a%3Ab', 'agent:my%2Fbot');
    expect(ref).toEqual({
      target_kind: 'agent',
      target_name: 'my/bot',
      kind: 'person',
      key: 'a:b',
    });
  });

  it('round-trips a key with a colon', () => {
    expect(formatSubjectParam('person', 'a:b')).toBe('person:a%3Ab');
  });

  it('rejects a missing param', () => {
    expect(parseSubjectRef(undefined, 'agent:x')).toBeNull();
  });
});

describe('RecordPage', () => {
  it('a malformed link prompts a repair', async () => {
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam={undefined}
        targetParam={undefined}
        writeEnds={unheldLineEnds}
      />,
      { client: client() },
    );
    expect(await screen.findByText('This record link is incomplete')).toBeInTheDocument();
  });

  it.each([
    ['person:100%', 'agent:assistant'],
    ['person:p-1', 'agent:%E0%A4%A'],
  ])(
    'a link that cannot be decoded prompts a repair: %s, %s',
    async (subjectParam, targetParam) => {
      renderWithFullAccess(
        <RecordPage
          stateName="profile"
          subjectParam={subjectParam}
          targetParam={targetParam}
          writeEnds={unheldLineEnds}
        />,
        { client: client() },
      );
      expect(await screen.findByText('This record link is incomplete')).toBeInTheDocument();
    },
  );

  it('a missing document creates one through the form (no blind PUT {})', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateRecord = vi.fn().mockResolvedValue(record({ tone: 'calm' }));
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          // No document yet reads as null (a 200 `{data: null}`), not a 404.
          getStateRecord: vi.fn().mockResolvedValue(null),
          putStateRecord,
        }),
      },
    );
    await user.click(await screen.findByRole('button', { name: 'Create' }));
    const textarea = await screen.findByLabelText('Document (JSON)');
    await user.clear(textarea);
    await user.type(textarea, '{{"tone":"calm"}');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putStateRecord).toHaveBeenCalledWith('profile', subject, { tone: 'calm' });
    });
  });

  it('an existing document edits and saves', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateRecord = vi.fn().mockResolvedValue(record({ tone: 'cool' }));
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ putStateRecord }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const textarea = await screen.findByLabelText('Document (JSON)');
    await user.clear(textarea);
    await user.type(textarea, '{{"tone":"cool"}');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putStateRecord).toHaveBeenCalledWith('profile', subject, { tone: 'cool' });
    });
  });

  it('Erase deletes the record behind a danger confirm', async () => {
    const user = userEvent.setup({ delay: null });
    const deleteStateRecord = vi.fn().mockResolvedValue({ erased: true });
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ deleteStateRecord }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Erase' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(
      'Erase record ‘person p-1’? Its document is deleted for good, and any subjects folded into ' +
        'it stop pointing to it. The Writes table keeps its rows, plus one for this erase, but no ' +
        'copy of the document. This cannot be undone.',
    );
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Erase' }));
    await waitFor(() => {
      expect(deleteStateRecord).toHaveBeenCalledWith('profile', subject);
    });
  });

  it('holds Cancel while an erase runs', async () => {
    const user = userEvent.setup({ delay: null });
    const held = heldWrite();
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ deleteStateRecord: held.write }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Erase' }));
    await expectCancelHeld(user, 'Erase', held);
  });

  it('a confirmed Erase shows its erase row in the Writes table', async () => {
    const user = userEvent.setup({ delay: null });
    const saveRow = writeRow(1_700_000_000.5, '2026-01-01T00:00:00Z', [['tone']]);
    // The platform records the erase with paths `[[]]` and a `seq` of 0.
    const eraseRow = writeRow(0, '2026-01-02T00:00:00Z', [[]]);
    const listStateWrites = vi
      .fn()
      .mockResolvedValueOnce({ items: [saveRow], next_cursor: null })
      .mockResolvedValue({ items: [eraseRow, saveRow], next_cursor: null });
    const getStateRecord = vi
      .fn()
      .mockResolvedValueOnce(record({ tone: 'warm' }))
      .mockResolvedValue(null);
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          getStateRecord,
          listStateWrites,
          deleteStateRecord: vi.fn().mockResolvedValue({ erased: true }),
        }),
      },
    );
    expect(await screen.findByText('2026-01-01T00:00:00Z')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Erase' }));
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Erase' }));
    expect(await screen.findByText('2026-01-02T00:00:00Z')).toBeInTheDocument();
    expect(screen.getByText('2026-01-01T00:00:00Z')).toBeInTheDocument();
  });

  it('a confirmed Erase after Load more shows the erase row on top of the paged trail', async () => {
    const user = userEvent.setup({ delay: null });
    const older = writeRow(1_700_000_000.5, '2026-01-01T00:00:00Z', [['tone']]);
    const newer = writeRow(1_700_000_050.5, '2026-01-02T00:00:00Z', [['tone']]);
    const eraseRow = writeRow(0, '2026-01-03T00:00:00Z', [[]]);
    let erased = false;
    const listStateWrites = vi
      .fn()
      .mockImplementation((_state: string, _subject: unknown, page?: { cursor?: string }) =>
        Promise.resolve(
          page?.cursor === undefined
            ? { items: erased ? [eraseRow] : [newer], next_cursor: erased ? '9' : '8' }
            : { items: erased ? [newer, older] : [older], next_cursor: null },
        ),
      );
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          listStateWrites,
          deleteStateRecord: vi.fn(() => {
            erased = true;
            return Promise.resolve({ erased: true });
          }),
        }),
      },
    );
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('2026-01-01T00:00:00Z')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Erase' }));
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Erase' }));
    expect(await screen.findByText('2026-01-03T00:00:00Z')).toBeInTheDocument();
    expect(screen.getByText('2026-01-02T00:00:00Z')).toBeInTheDocument();
    expect(screen.getByText('2026-01-01T00:00:00Z')).toBeInTheDocument();
  });

  it('Erase on a folded subject names the record it really erases', async () => {
    const user = userEvent.setup({ delay: null });
    const canonical = { ...subject, key: 'p-2' };
    const deleteStateRecord = vi.fn().mockResolvedValue({ erased: true });
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          getStateRecord: vi.fn().mockResolvedValue({
            ...record({ tone: 'warm' }),
            canonical_subject: canonical,
            folded_from: [subject],
          }),
          deleteStateRecord,
        }),
      },
    );
    await user.click(await screen.findByRole('button', { name: 'Erase' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(
      'Erase record ‘person p-2’? ‘person p-1’ is folded into it, so the document shown here is ' +
        'its document. That document is deleted for good, and every subject folded into ‘person ' +
        'p-2’ stops pointing to it, ‘person p-1’ included, which is left with no document. The ' +
        'erase is recorded in the Writes of ‘person p-2’, not here: this Writes table then shows ' +
        'only the writes made to ‘person p-1’ before its fold. This cannot be undone.',
    );
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Erase' }));
    await waitFor(() => {
      expect(deleteStateRecord).toHaveBeenCalledWith('profile', subject);
    });
  });

  it('a confirmed Fold shows the fold row in the Writes table', async () => {
    const user = userEvent.setup({ delay: null });
    const saveRow = writeRow(1_700_000_000.5, '2026-01-01T00:00:00Z', [['tone']]);
    // After a fold the subject's trail reads through to the target, fold row on top.
    const foldRow = writeRow(1_700_000_100.25, '2026-01-03T00:00:00Z', [[]]);
    const listStateWrites = vi
      .fn()
      .mockResolvedValueOnce({ items: [saveRow], next_cursor: null })
      .mockResolvedValue({ items: [foldRow], next_cursor: null });
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          listStateWrites,
          foldStateRecord: vi.fn().mockResolvedValue(record({ tone: 'warm' })),
        }),
      },
    );
    expect(await screen.findByText('2026-01-01T00:00:00Z')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Key'), 'p-2');
    await user.click(screen.getByRole('button', { name: 'Fold' }));
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Fold' }));
    expect(await screen.findByText('2026-01-03T00:00:00Z')).toBeInTheDocument();
  });

  it('Fold merges this subject into another behind a danger confirm', async () => {
    const user = userEvent.setup({ delay: null });
    const foldStateRecord = vi.fn().mockResolvedValue(record({ tone: 'warm' }));
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ foldStateRecord }) },
    );
    await screen.findByText('Fold into');
    await user.type(screen.getByLabelText('Key'), 'p-2');
    await user.click(screen.getByRole('button', { name: 'Fold' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Fold subject')).toBeInTheDocument();
    expect(dialog).toHaveTextContent(
      'Fold ‘person p-1’ into ‘person p-2’? Its document merges into the document of ‘person ' +
        'p-2’; where both have a member, ‘person p-2’ keeps its own value. Then this subject’s ' +
        'document is deleted, and this subject, with any subjects already folded into it, ' +
        'resolves to ‘person p-2’ from now on. This cannot be undone.',
    );
    expect(foldStateRecord).not.toHaveBeenCalled();
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Fold' }));
    await waitFor(() => {
      expect(foldStateRecord).toHaveBeenCalledWith(
        'profile',
        subject,
        {
          target_kind: 'agent',
          target_name: 'assistant',
          kind: 'person',
          key: 'p-2',
        },
        'merge',
      );
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText('Key')).toHaveValue('');
  });

  it('holds Cancel while a fold runs', async () => {
    const user = userEvent.setup({ delay: null });
    const held = heldWrite();
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ foldStateRecord: held.write }) },
    );
    await screen.findByText('Fold into');
    await user.type(screen.getByLabelText('Key'), 'p-2');
    await user.click(screen.getByRole('button', { name: 'Fold' }));
    await expectCancelHeld(user, 'Fold', held);
  });

  it('cancelling the fold confirm sends nothing', async () => {
    const user = userEvent.setup({ delay: null });
    const foldStateRecord = vi.fn().mockResolvedValue(record({ tone: 'warm' }));
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ foldStateRecord }) },
    );
    await screen.findByText('Fold into');
    await user.type(screen.getByLabelText('Key'), 'p-2');
    await user.click(screen.getByRole('button', { name: 'Fold' }));
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(foldStateRecord).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Key')).toHaveValue('p-2');
  });

  it('the Writes card renders the audit trail', async () => {
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          listStateWrites: vi.fn().mockResolvedValue({
            items: [
              {
                seq: 1,
                at: '2026-01-01T00:00:00Z',
                origin: {
                  door: 'api:states',
                  consumer: 'cli',
                  meta: { step: 'greet' },
                  run_id: 'r-1',
                  actor: 'u-1',
                  turn_id: null,
                  inbound_id: null,
                  op_id: null,
                },
                paths: [['tone']],
              },
            ],
            next_cursor: null,
          }),
        }),
      },
    );
    expect(await screen.findByText('api:states')).toBeInTheDocument();
    expect(screen.getByText('u-1')).toBeInTheDocument();
    // The opaque provenance meta renders as compact single-line JSON.
    const meta = screen.getByText('{"step":"greet"}');
    expect(meta).toBeInTheDocument();
    expect(meta).toHaveAttribute('title', '{"step":"greet"}');
  });

  it('a 501 shows FeatureDisabled', async () => {
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          getStateRecord: vi.fn().mockRejectedValue(new ApiError('no store', 501)),
        }),
      },
    );
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
  });

  it('a failed declaration read renders ErrorState, never the raw JSON editor', async () => {
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ getState: vi.fn().mockRejectedValue(new Error('state read failed')) }) },
    );
    expect(await screen.findByText('state read failed')).toBeInTheDocument();
    // No silent fall to the JSON editor / an empty fold.
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByLabelText('Document (JSON)')).toBeNull();
  });

  it('a 501 on the declaration read shows FeatureDisabled', async () => {
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ getState: vi.fn().mockRejectedValue(new ApiError('no store', 501)) }) },
    );
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
  });

  it('a representable schema edits through the SchemaForm and saves the value', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateRecord = vi.fn().mockResolvedValue(record({ tone: 'warm' }));
    const representable = {
      ...detail(),
      effective_schema: { type: 'object', properties: { tone: { type: 'string' } } },
    } as unknown as StateDetail;
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ getState: vi.fn().mockResolvedValue(representable), putStateRecord }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    // The schema-driven field renders (not the JSON textarea).
    expect(await screen.findByText('tone')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(putStateRecord).toHaveBeenCalledWith('profile', subject, { tone: 'warm' });
    });
  });

  it('a malformed JSON document blocks the save with a loud inline error', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateRecord = vi.fn();
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ putStateRecord }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const textarea = await screen.findByLabelText('Document (JSON)');
    await user.clear(textarea);
    await user.type(textarea, 'not json');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Invalid JSON/)).toBeInTheDocument();
    expect(putStateRecord).not.toHaveBeenCalled();
  });

  it('after a refused save, a malformed JSON save shows the JSON error, and the refusal nowhere', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'tone must be a string';
    const putStateRecord = vi.fn().mockRejectedValue(new ApiError(refusal, 400));
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ putStateRecord }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const textarea = await screen.findByLabelText('Document (JSON)');
    await user.clear(textarea);
    await user.type(textarea, '{{"tone":1}');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.clear(textarea);
    await user.type(textarea, 'not json');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/Invalid JSON/)).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(putStateRecord).toHaveBeenCalledOnce();
  });

  it('after a refused save, Cancel then Edit opens the editor with the refusal nowhere', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'tone must be a string';
    const putStateRecord = vi.fn().mockRejectedValue(new ApiError(refusal, 400));
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ putStateRecord }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const textarea = await screen.findByLabelText('Document (JSON)');
    await user.clear(textarea);
    await user.type(textarea, '{{"tone":1}');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));

    expect(await screen.findByLabelText('Document (JSON)')).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(putStateRecord).toHaveBeenCalledOnce();
  });

  it('a refused fold renders in the confirm', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          foldStateRecord: vi.fn().mockRejectedValue(new Error('cannot fold onto self')),
        }),
      },
    );
    await screen.findByText('Fold into');
    await user.type(screen.getByLabelText('Key'), 'p-2');
    await user.click(screen.getByRole('button', { name: 'Fold' }));
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Fold' }));
    expect(await within(dialog).findByText('cannot fold onto self')).toBeInTheDocument();
  });

  it('notes when a document was folded from other subjects', async () => {
    const folded = {
      state: 'profile',
      subject,
      data: { tone: 'warm' },
      seq: 3,
      canonical_subject: subject,
      folded_from: [{ target_kind: 'agent', target_name: 'assistant', kind: 'person', key: 'p-0' }],
    };
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ getStateRecord: vi.fn().mockResolvedValue(folded) }) },
    );
    expect(await screen.findByText(/Folded from 1 other/)).toBeInTheDocument();
  });

  it('names the subject whose document a folded subject shows', async () => {
    const user = userEvent.setup({ delay: null });
    const canonical = { ...subject, key: 'p-2' };
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          getStateRecord: vi.fn().mockResolvedValue({
            ...record({ tone: 'warm' }),
            canonical_subject: canonical,
            folded_from: [subject],
          }),
        }),
      },
    );
    const line = '‘person p-1’ is folded into ‘person p-2’: this is the document of ‘person p-2’.';
    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(screen.queryByText(/Folded from/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(await screen.findByLabelText('Document (JSON)')).toBeInTheDocument();
    expect(screen.getByText(line)).toBeInTheDocument();
  });

  it('a writes read error surfaces loudly', async () => {
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ listStateWrites: vi.fn().mockRejectedValue(new Error('writes down')) }) },
    );
    expect(await screen.findByText('writes down')).toBeInTheDocument();
  });

  it('the Writes table scrolls in its own named region', async () => {
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: client({
          listStateWrites: vi.fn().mockResolvedValue({
            items: [writeRow(1, '2026-01-01T00:00:00Z', [['tone']])],
            next_cursor: null,
          }),
        }),
      },
    );
    expectInScrollRegion(await screen.findByRole('table'), 'Writes');
  });

  it('the Writes card pages with Load more', async () => {
    const user = userEvent.setup({ delay: null });
    const entry = (seq: number) => ({
      seq,
      at: '2026-01-01T00:00:00Z',
      origin: {
        door: 'api:states',
        consumer: null,
        meta: null,
        run_id: null,
        actor: null,
        turn_id: null,
        inbound_id: null,
        op_id: null,
      },
      paths: [],
    });
    const listStateWrites = vi
      .fn()
      .mockResolvedValueOnce({ items: [entry(1)], next_cursor: 'c2' })
      .mockResolvedValueOnce({ items: [entry(2)], next_cursor: null });
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ listStateWrites }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    await waitFor(() => {
      expect(listStateWrites).toHaveBeenCalledTimes(2);
    });
  });

  it('two erase rows (both seq 0) on different pages both show after Load more', async () => {
    const user = userEvent.setup({ delay: null });
    const listStateWrites = vi
      .fn()
      .mockResolvedValueOnce({
        items: [writeRow(0, '2026-02-01T00:00:00Z', [[]])],
        next_cursor: '7',
      })
      .mockResolvedValueOnce({
        items: [writeRow(0, '2026-01-01T00:00:00Z', [[]])],
        next_cursor: null,
      });
    renderWithFullAccess(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      { client: client({ listStateWrites }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    await waitFor(() => {
      expect(listStateWrites).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('2026-01-01T00:00:00Z')).toBeInTheDocument();
    expect(screen.getByText('2026-02-01T00:00:00Z')).toBeInTheDocument();
  });

  it('rows sharing a seq render without a duplicate-key error', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      renderWithFullAccess(
        <RecordPage
          stateName="profile"
          subjectParam="person:p-1"
          targetParam="agent:assistant"
          writeEnds={unheldLineEnds}
        />,
        {
          client: client({
            listStateWrites: vi.fn().mockResolvedValue({
              items: [
                writeRow(0, '2026-02-01T00:00:00Z', [[]]),
                writeRow(0, '2026-01-01T00:00:00Z', [[]]),
              ],
              next_cursor: null,
            }),
          }),
        },
      );
      expect(await screen.findByText('2026-01-01T00:00:00Z')).toBeInTheDocument();
      expect(screen.getByText('2026-02-01T00:00:00Z')).toBeInTheDocument();
      const keyErrors = consoleError.mock.calls.filter((call) =>
        call.some((arg) => typeof arg === 'string' && arg.includes('same key')),
      );
      expect(keyErrors).toEqual([]);
    } finally {
      consoleError.mockRestore();
    }
  });
});
