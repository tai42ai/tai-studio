/**
 * The runs filter bar: each filter written to the URL by Apply and read by the index, the
 * window written at once, Clear filters, the draft re-seeded from the URL, the Preset field's
 * read states, and the keyboard focus through Apply, Clear filters and Retry.
 */
import { ApiError } from '@tai42/api-client';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FilterBar } from './FilterBar';
import type { ObservabilitySearch } from './filters';
import { ObservabilityPage } from './ObservabilityPage';
import { renderWithLiveUrl, renderWithProviders } from './test-utils';
import { chooseFilter, onePage, ownRun, runsClient } from './test-utils-runs';

const presetNamed = (...names: string[]) =>
  vi.fn().mockResolvedValue(names.map((name) => ({ name })));

const presetControl = () => screen.getByRole('combobox', { name: 'Preset' });

const button = (name: string) => screen.getByRole('button', { name });

describe('FilterBar — the filters and the URL', () => {
  it.each([
    ['Principal', 'Principal id', 'principal'],
    ['Session', 'Session id', 'session'],
  ] as const)('writes %s to the URL on Apply', async (label, placeholder, field) => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(<FilterBar search={{ tab: 'runs', from: '7d' }} />, {
      client: runsClient({}),
    });

    const input = screen.getByRole('textbox', { name: label });
    expect(input).toHaveAttribute('placeholder', placeholder);
    expect(input).toHaveStyle({ fontFamily: 'var(--tai-font-mono)' });
    await user.type(input, 'abc-1');
    expect(navigate).not.toHaveBeenCalled();
    await user.click(button('Apply'));
    expect(navigate).toHaveBeenCalledWith('observability', {
      tab: 'runs',
      from: '7d',
      [field]: 'abc-1',
    });
  });

  it.each([
    ['Principal', 'principal'],
    ['Session', 'session'],
  ] as const)('applies the filters on Enter in %s', async (label, field) => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(
      <FilterBar search={{ tab: 'runs', outcome: 'error' }} />,
      { client: runsClient({}) },
    );

    await user.type(screen.getByRole('textbox', { name: label }), 'abc-1{Enter}');
    expect(navigate).toHaveBeenCalledExactlyOnceWith('observability', {
      tab: 'runs',
      outcome: 'error',
      [field]: 'abc-1',
    });
  });

  it('trims a padded id, and reads spaces alone as no filter', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(
      <FilterBar search={{ tab: 'runs', principal: 'alice' }} />,
      { client: runsClient({}) },
    );

    const principal = screen.getByRole('textbox', { name: 'Principal' });
    await user.clear(principal);
    await user.type(principal, '   ');
    await user.type(screen.getByRole('textbox', { name: 'Session' }), ' s-1 ');
    await user.click(button('Apply'));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'runs', session: 's-1' });
  });

  it('writes the chosen preset to the URL on Apply, "Any preset" first in the list', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(<FilterBar search={{ tab: 'runs' }} />, {
      client: runsClient({ listPresets: presetNamed('nightly', 'weekly') }),
    });

    await waitFor(() => {
      expect(presetControl()).toBeEnabled();
    });
    expect(presetControl()).toHaveTextContent('Any preset');
    await user.click(presetControl());
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Any preset',
      'nightly',
      'weekly',
    ]);
    await user.click(screen.getByRole('option', { name: 'weekly' }));
    await user.click(button('Apply'));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'runs', preset: 'weekly' });
  });

  it('writes the chosen outcome to the URL on Apply', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(<FilterBar search={{ tab: 'runs' }} />, {
      client: runsClient({}),
    });

    await user.click(screen.getByRole('combobox', { name: 'Outcome' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Any outcome',
      'Running',
      'Success',
      'Error',
      'Parked',
      'Aborted',
    ]);
    await user.click(screen.getByRole('option', { name: 'Error' }));
    await user.click(button('Apply'));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'runs', outcome: 'error' });
  });

  it('drops a filter emptied or set back to any on Apply', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(
      <FilterBar
        search={{
          tab: 'runs',
          principal: 'alice',
          preset: 'nightly',
          session: 's-1',
          outcome: 'error',
        }}
      />,
      { client: runsClient({ listPresets: presetNamed('nightly') }) },
    );

    await waitFor(() => {
      expect(presetControl()).toBeEnabled();
    });
    await user.clear(screen.getByRole('textbox', { name: 'Principal' }));
    await user.clear(screen.getByRole('textbox', { name: 'Session' }));
    await chooseFilter(user, 'Preset', 'Any preset');
    await chooseFilter(user, 'Outcome', 'Any outcome');
    await user.click(button('Apply'));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'runs' });
  });

  it('clears the four filters and keeps the window', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(
      <FilterBar
        search={{
          tab: 'runs',
          from: '7d',
          principal: 'alice',
          preset: 'nightly',
          session: 's-1',
          outcome: 'error',
        }}
      />,
      { client: runsClient({}) },
    );

    await user.click(button('Clear filters'));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'runs', from: '7d' });
  });

  it('drops a draft never applied on Clear filters', async () => {
    const user = userEvent.setup();
    renderWithProviders(<FilterBar search={{ tab: 'runs' }} />, { client: runsClient({}) });

    await user.type(screen.getByRole('textbox', { name: 'Session' }), 's-1');
    await user.click(button('Clear filters'));
    expect(screen.getByRole('textbox', { name: 'Session' })).toHaveValue('');
  });

  it('writes a chosen window to the URL at once, clearing any explicit `to`', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(
      <FilterBar search={{ tab: 'runs', from: '24h', to: '2026-01-02T00:00:00Z' }} />,
      { client: runsClient({}) },
    );

    await user.click(button('Last 7 days'));
    expect(navigate).toHaveBeenCalledWith('observability', { tab: 'runs', from: '7d' });
  });

  it('re-seeds the draft when the URL changes underneath it', () => {
    function Bar({ filters }: { readonly filters: ObservabilitySearch }): ReactElement {
      return <FilterBar search={{ tab: 'runs', ...filters }} />;
    }
    const { rerender } = renderWithProviders(<Bar filters={{}} />, { client: runsClient({}) });
    expect(screen.getByRole('combobox', { name: 'Outcome' })).toHaveTextContent('Any outcome');

    rerender(
      <Bar filters={{ principal: 'alice', preset: 'nightly', session: 's-1', outcome: 'error' }} />,
    );
    expect(screen.getByRole('textbox', { name: 'Principal' })).toHaveValue('alice');
    expect(presetControl()).toHaveTextContent('nightly');
    expect(screen.getByRole('textbox', { name: 'Session' })).toHaveValue('s-1');
    expect(screen.getByRole('combobox', { name: 'Outcome' })).toHaveTextContent('Error');
  });

  it('says whose rows the Principal filter matches', () => {
    renderWithProviders(<FilterBar search={{ tab: 'runs' }} />, { client: runsClient({}) });
    expect(screen.getByRole('textbox', { name: 'Principal' })).toHaveAccessibleDescription(
      "Matches your own rows. Another person's rows are listed as facts only and never by principal.",
    );
  });
});

describe('FilterBar — the Preset field while its list is not there', () => {
  it('is disabled while the presets load, the filter in the URL still shown', () => {
    renderWithProviders(<FilterBar search={{ tab: 'runs', preset: 'nightly' }} />, {
      client: runsClient({ listPresets: vi.fn(() => new Promise<never>(() => undefined)) }),
    });
    expect(presetControl()).toBeDisabled();
    expect(presetControl()).toHaveTextContent('nightly');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it("is disabled under the server's text where the read is refused, and Retry reads again", async () => {
    const user = userEvent.setup();
    const listPresets = presetNamed('nightly').mockRejectedValueOnce(
      new ApiError('presets are not yours to read', 403),
    );
    renderWithProviders(<FilterBar search={{ tab: 'runs', preset: 'nightly' }} />, {
      client: runsClient({ listPresets }),
    });

    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(presetControl()).toBeEnabled();
    });
    expect(listPresets).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('presets are not yours to read')).toBeNull();
    expect(screen.getByRole('group', { name: 'Filter runs' })).toHaveFocus();
  });

  it('keeps and clears the preset in the URL while the read has failed', async () => {
    const user = userEvent.setup();
    const { navigate } = renderWithProviders(
      <FilterBar search={{ tab: 'runs', preset: 'nightly' }} />,
      {
        client: runsClient({
          listPresets: vi.fn().mockRejectedValue(new ApiError('presets are away', 503)),
        }),
      },
    );

    await screen.findByText('presets are away');
    expect(presetControl()).toBeDisabled();
    expect(presetControl()).toHaveTextContent('nightly');
    expect(presetControl()).toHaveAccessibleDescription('presets are away');
    await user.click(button('Apply'));
    expect(navigate).toHaveBeenLastCalledWith('observability', { tab: 'runs', preset: 'nightly' });
    await user.click(button('Clear filters'));
    expect(navigate).toHaveBeenLastCalledWith('observability', { tab: 'runs' });
  });

  it('keeps the list through a failed re-read, which the page says', async () => {
    const listPresets = presetNamed('nightly');
    const { queryClient } = renderWithProviders(<FilterBar search={{ tab: 'runs' }} />, {
      client: runsClient({ listPresets }),
    });
    await waitFor(() => {
      expect(presetControl()).toBeEnabled();
    });

    listPresets.mockRejectedValueOnce(new ApiError('presets are away', 503));
    await act(async () => {
      await queryClient.refetchQueries();
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('presets are away');
    expect(presetControl()).toBeEnabled();
  });
});

describe('FilterBar — over the runs read', () => {
  it('sends every applied filter to the index and keeps the focus on Apply', async () => {
    const user = userEvent.setup();
    const listRuns = onePage([ownRun('r1', 't1')]);
    renderWithLiveUrl<'observability'>((search) => <ObservabilityPage search={search} />, {
      client: runsClient({ listRuns, listPresets: presetNamed('nightly') }),
      initialSearch: { tab: 'runs' },
    });

    await screen.findByTestId('run-row-r1');
    await user.type(screen.getByRole('textbox', { name: 'Principal' }), 'alice');
    await user.type(screen.getByRole('textbox', { name: 'Session' }), 's-1');
    await chooseFilter(user, 'Preset', 'nightly');
    await chooseFilter(user, 'Outcome', 'Parked');
    expect(listRuns).toHaveBeenCalledTimes(1);
    await user.click(button('Apply'));

    await waitFor(() => {
      expect(listRuns).toHaveBeenLastCalledWith(
        expect.objectContaining({
          principal: 'alice',
          preset: 'nightly',
          session: 's-1',
          outcome: 'parked',
        }),
        expect.anything(),
      );
    });
    expect(listRuns).toHaveBeenCalledTimes(2);
    expect(button('Apply')).toHaveFocus();
  });

  it('disables no pressed control while the runs are read, so the focus stays on it', () => {
    renderWithProviders(<ObservabilityPage search={{ tab: 'runs' }} />, {
      client: runsClient({ listRuns: vi.fn(() => new Promise<never>(() => undefined)) }),
    });
    expect(button('Apply')).toBeEnabled();
    expect(button('Clear filters')).toBeEnabled();
    expect(button('Last 7 days')).toBeEnabled();
  });
});
