/** The hook over the app's client and query cache. */
import { useQuery } from '@tanstack/react-query';
import { configure, screen } from '@testing-library/react';
import { type ReactNode, useState } from 'react';
import { expect, it, onTestFinished, vi } from 'vitest';

import { renderWithProviders } from '../../test-utils';
import { sessionFrame } from '../fold/test-utils';
import { openConnection } from './test-utils';
import { useSessionStream } from './use-session-stream';

const ASLEEP = sessionFrame('session.asleep', {});

function Detail({ id, read }: { readonly id: string; readonly read: () => Promise<string> }) {
  const record = useQuery({ queryKey: ['record', id], queryFn: read });
  const { timeline, connection } = useSessionStream(id, ['record', id]);
  return (
    <p>
      {`${id}: ${connection.state}, ${String(timeline.rows.length)} rows, record ${record.data ?? 'none'}`}
    </p>
  );
}

function Switching({ read }: { readonly read: () => Promise<string> }): ReactNode {
  const [id, setId] = useState('ses-1');
  return (
    <>
      <button
        onClick={() => {
          setId('ses-2');
        }}
      >
        Next
      </button>
      <Detail id={id} read={read} />
    </>
  );
}

it('streams the session and reads its record again, one stream however often it renders', async () => {
  let reads = 0;
  const streamSessionEvents = vi.fn(() => Promise.resolve(openConnection(ASLEEP)));
  renderWithProviders(
    <Detail id="ses-1" read={() => Promise.resolve(`v${String((reads += 1))}`)} />,
    {
      client: { streamSessionEvents },
    },
  );
  expect(await screen.findByText('ses-1: live, 1 rows, record v2')).toBeInTheDocument();
  expect(streamSessionEvents).toHaveBeenCalledTimes(1);
  expect(streamSessionEvents).toHaveBeenCalledWith('ses-1', expect.any(AbortSignal), undefined);
});

it('starts over on another session, and stops the stream it leaves', async () => {
  const signals: AbortSignal[] = [];
  const streamSessionEvents = vi.fn((id: string, signal: AbortSignal) => {
    signals.push(signal);
    return Promise.resolve(id === 'ses-1' ? openConnection(ASLEEP) : openConnection());
  });
  const { unmount } = renderWithProviders(<Switching read={() => Promise.resolve('v')} />, {
    client: { streamSessionEvents },
  });
  await screen.findByText('ses-1: live, 1 rows, record v');
  screen.getByRole('button', { name: 'Next' }).click();
  expect(await screen.findByText('ses-2: live, 0 rows, record v')).toBeInTheDocument();
  expect(signals.map(({ aborted }) => aborted)).toEqual([true, false]);
  unmount();
  expect(signals.map(({ aborted }) => aborted)).toEqual([true, true]);
});

it('folds the history once where effects run twice', async () => {
  configure({ reactStrictMode: true });
  onTestFinished(() => {
    configure({ reactStrictMode: false });
  });
  const streamSessionEvents = vi.fn(() => Promise.resolve(openConnection(ASLEEP)));
  renderWithProviders(<Detail id="ses-1" read={() => Promise.resolve('v')} />, {
    client: { streamSessionEvents },
  });
  expect(await screen.findByText('ses-1: live, 1 rows, record v')).toBeInTheDocument();
  expect(streamSessionEvents).toHaveBeenCalledTimes(2);
});
