/**
 * The state records' writes under the caller's grant, each offered by its own route: a record's
 * save, erase and fold, the content search, and a pending save's retry and discard. The record,
 * the subjects and the saves stay readable without any of them.
 */
import { apiRoutes, type PendingSave, type StateDetail } from '@tai42/api-client';
import { unheldLineEnds } from '@tai42/test-support';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PendingSavesCard } from './PendingSavesCard';
import { RecordPage } from './RecordPage';
import { RecordsTab } from './RecordsTab';
import { grantedProjection, renderWithProviders, unsharedOwnership } from './test-utils';

interface Route {
  readonly method: string;
  readonly path: string;
}

const SAVE = apiRoutes.put_api_states_name_records_target_kind_target_name_kind_key;
const ERASE = apiRoutes.delete_api_states_name_records_target_kind_target_name_kind_key;
const FOLD = apiRoutes.post_api_states_name_records_target_kind_target_name_kind_key_fold;
const READ = apiRoutes.get_api_states_name_records_target_kind_target_name_kind_key;
const SEARCH = apiRoutes.post_api_states_name_records_search;
const RETRY = apiRoutes.post_api_state_pending_saves_id_retry;
const DISCARD = apiRoutes.delete_api_state_pending_saves_id;

const SAVE_OUTSIDE = 'Saving this record is outside your access — it is shown read-only.';
const FOLD_OUTSIDE =
  'Folding this subject is outside your access — it needs write access to states.';
const SEARCH_OUTSIDE =
  'Searching records is outside your access — it needs write access to states.';

const subject = { target_kind: 'agent', target_name: 'assistant', kind: 'person', key: 'p-1' };
const state: StateDetail = {
  name: 'profile',
  description: '',
  schema: {},
  subject_kinds: ['person'],
  default_subject_kind: 'person',
  retention_days: null,
  effective_schema: {},
  regimes: [],
  attachments: [],
  updated_at: null,
  ...unsharedOwnership,
};

describe("a record's writes", () => {
  function renderRecord(route: Route, { missing = false } = {}) {
    renderWithProviders(
      <RecordPage
        stateName="profile"
        subjectParam="person:p-1"
        targetParam="agent:assistant"
        writeEnds={unheldLineEnds}
      />,
      {
        client: {
          getState: vi.fn().mockResolvedValue(state),
          getStateRecord: vi.fn().mockResolvedValue(
            missing
              ? null
              : {
                  state: 'profile',
                  subject,
                  data: { tone: 'warm' },
                  seq: 2,
                  canonical_subject: subject,
                  folded_from: [],
                },
          ),
          listStateWrites: vi.fn().mockResolvedValue({ items: [], next_cursor: null }),
        },
        projection: grantedProjection(route),
      },
    );
  }

  it('a reader sees the document and the fold card, each over its line', async () => {
    renderRecord(READ);
    expect(await screen.findByText(/warm/)).toBeInTheDocument();
    expect(await screen.findByText(SAVE_OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Erase' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Fold into' })).toBeInTheDocument();
    expect(screen.getByText(FOLD_OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fold' })).toBeNull();
  });

  it('a reader of a missing record is not invited to create it', async () => {
    renderRecord(READ, { missing: true });
    expect(await screen.findByText('No record for this subject yet')).toBeInTheDocument();
    expect(await screen.findAllByText(SAVE_OUTSIDE)).toHaveLength(1);
    expect(screen.queryByText(/^Create a document/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create' })).toBeNull();
  });

  it('the save route offers Edit alone', async () => {
    renderRecord(SAVE);
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Erase' })).toBeNull();
    expect(screen.queryByText(SAVE_OUTSIDE)).toBeNull();
    expect(screen.getByText(FOLD_OUTSIDE)).toBeInTheDocument();
  });

  it('the save route offers Create where there is no record', async () => {
    renderRecord(SAVE, { missing: true });
    expect(await screen.findByRole('button', { name: 'Create' })).toBeInTheDocument();
    expect(screen.queryByText(SAVE_OUTSIDE)).toBeNull();
  });

  it('the erase route offers Erase, the document still said read-only', async () => {
    renderRecord(ERASE);
    expect(await screen.findByRole('button', { name: 'Erase' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByText(SAVE_OUTSIDE)).toBeInTheDocument();
  });

  it('the fold route offers the fold alone', async () => {
    renderRecord(FOLD);
    expect(await screen.findByRole('button', { name: 'Fold' })).toBeInTheDocument();
    expect(screen.queryByText(FOLD_OUTSIDE)).toBeNull();
    expect(await screen.findByText(SAVE_OUTSIDE)).toBeInTheDocument();
  });
});

describe('the content search', () => {
  function renderTab(route: Route) {
    renderWithProviders(<RecordsTab state={state} />, {
      client: {
        listConversationRoutes: vi.fn().mockResolvedValue({ items: [], total: 0 }),
        listStateSubjects: vi.fn().mockResolvedValue({
          subjects: [{ subject, updated_at: 1767225600 }],
          next_cursor: null,
          held: [],
        }),
      },
      projection: grantedProjection(route),
    });
  }

  it('a reader sees the subjects and the search card over its line', async () => {
    renderTab(apiRoutes.get_api_states_name_subjects);
    expect(await screen.findByText('p-1')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Search records' })).toBeInTheDocument();
    expect(await screen.findByText(SEARCH_OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
  });

  it('the search route offers the search', async () => {
    renderTab(SEARCH);
    expect(await screen.findByRole('button', { name: 'Search' })).toBeInTheDocument();
    expect(screen.queryByText(SEARCH_OUTSIDE)).toBeNull();
  });
});

describe("a pending save's writes", () => {
  const failed = {
    id: '17',
    status: 'failed',
    run_id: 'Zq3vK8mP2xL9wT4nR7bY1c',
    states: ['profile'],
    subjects: [{ state: 'profile', subject }],
    calls: [],
    attempts: 2,
    last_error: 'store down',
    failed_phase: 'records',
    landed_status: null,
    created_at: '2026-01-01T00:00:00Z',
    failed_at: '2026-01-01T00:01:00Z',
  } as unknown as PendingSave;

  /** The failed save's row, once drawn. */
  async function rowUnder(route: Route) {
    renderWithProviders(<PendingSavesCard writeEnds={unheldLineEnds} />, {
      client: {
        listPendingSaves: vi.fn().mockResolvedValue({
          items: [failed],
          next_cursor: null,
          outstanding: 1,
          failed: 1,
          awaiting_outcome: 0,
          parked: 0,
        }),
      },
      projection: grantedProjection(route),
    });
    const row = (await screen.findByText('17')).closest('tr');
    if (row === null) throw new Error('no row of the pending save');
    return within(row);
  }

  it('a reader sees the save with neither act', async () => {
    const row = await rowUnder(apiRoutes.get_api_state_pending_saves);
    expect(row.getByText('store down')).toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(row.queryByRole('button', { name: 'Discard' })).toBeNull();
  });

  it('the retry route offers Retry alone', async () => {
    const row = await rowUnder(RETRY);
    expect(await row.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Discard' })).toBeNull();
  });

  it('the discard route offers Discard alone', async () => {
    const row = await rowUnder(DISCARD);
    expect(await row.findByRole('button', { name: 'Discard' })).toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
