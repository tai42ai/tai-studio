import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithRefusalReaders } from '../test-listing-refusals';
import { pressHeld } from '../test-press-held';
import { deferred, flushResizeObservers, setElementOverflow } from '../testing';
import { type VersionHistoryEntry, VersionHistoryPanel } from './version-history-panel';

const VERSIONS: VersionHistoryEntry[] = [
  {
    version: 1,
    body: { fixed_kwargs: { units: 'metric' } },
    is_current: false,
    created_at: '2024-01-01T00:00:02+00:00',
  },
  {
    version: 2,
    body: { fixed_kwargs: { units: 'imperial' } },
    is_current: true,
    created_at: '2024-01-01T00:00:03+00:00',
  },
];

const THREE: VersionHistoryEntry[] = [
  ...VERSIONS,
  { version: 3, body: {}, is_current: false, created_at: '2024-01-01T00:00:04+00:00' },
];

/** The page's line of a panel whose test reads none. */
const unheld = { opened: () => undefined, failed: () => undefined, noted: () => undefined };

/** Version 1 carrying the given tags, paired with the (tag-less) current version 2. */
function taggedPair(tags: string[]): VersionHistoryEntry[] {
  return [
    {
      version: 1,
      body: { fixed_kwargs: { units: 'metric' } },
      is_current: false,
      created_at: '2024-01-01T00:00:02+00:00',
      tags,
    },
    {
      version: 2,
      body: { fixed_kwargs: { units: 'imperial' } },
      is_current: true,
      created_at: '2024-01-01T00:00:03+00:00',
    },
  ];
}

/** One version row's cell at `column` (0-based), failing loudly when it is absent. */
function cellOf(version: number, column: number): HTMLElement {
  const cells = within(screen.getByTestId(`version-row-${String(version)}`)).getAllByRole('cell');
  const cell = cells[column];
  if (cell === undefined)
    throw new Error(`version row ${String(version)} has no cell ${String(column)}`);
  return cell;
}

describe('VersionHistoryPanel', () => {
  it('renders each version with a current badge on the active one', () => {
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );

    expect(screen.getByTestId('version-row-1')).toBeInTheDocument();
    expect(screen.getByTestId('version-row-2')).toBeInTheDocument();
    // The current version (2) is selected by default and shows the Current badge.
    expect(screen.getByText('Current')).toBeInTheDocument();
  });

  it('shows the selected version body and switches on View', async () => {
    const user = userEvent.setup();
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );

    // Defaults to the current version's body.
    expect(screen.getByText('Version 2 body')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View version 1' }));
    expect(screen.getByText('Version 1 body')).toBeInTheDocument();
  });

  it('the current version cannot be rolled back to (its Roll back is disabled)', () => {
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Roll back to version 2' })).toBeDisabled();
  });

  it('rolls back only after the confirm dialog is confirmed', async () => {
    const user = userEvent.setup();
    const onRollback = vi.fn().mockResolvedValue(undefined);
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={onRollback}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Roll back to version 1' }));
    // A confirm dialog appears; the callback has NOT fired yet.
    expect(onRollback).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Roll back' }));

    expect(onRollback).toHaveBeenCalledWith(1);
  });

  it('closes the confirm once the rollback lands, never before', async () => {
    const user = userEvent.setup();
    const rollback = deferred<undefined>();
    render(
      <VersionHistoryPanel
        versions={VERSIONS}
        record="preset paris"
        onRollback={() => rollback.promise}
        lineEnds={unheld}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Roll back to version 1' }));
    await user.click(screen.getByRole('button', { name: 'Roll back' }));
    expect(screen.getByRole('button', { name: 'Rolling back…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    await act(async () => {
      rollback.resolve(undefined);
      await Promise.resolve();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the focus on Roll back once its version is the current one', async () => {
    const user = userEvent.setup();
    const panel = (versions: VersionHistoryEntry[]) => (
      <VersionHistoryPanel
        versions={versions}
        record="preset paris"
        onRollback={() => Promise.resolve()}
        lineEnds={unheld}
      />
    );
    const { rerender } = render(panel(VERSIONS));
    const rollBack = screen.getByRole('button', { name: 'Roll back to version 1' });
    await user.click(rollBack);
    await user.click(screen.getByRole('button', { name: 'Roll back' }));
    await waitFor(() => {
      expect(rollBack).toHaveFocus();
    });
    rerender(panel(VERSIONS.map((entry) => ({ ...entry, is_current: entry.version === 1 }))));
    await pressHeld(user, rollBack);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("holds a refused rollback in its confirm, never on the page's line", async () => {
    const user = userEvent.setup();
    const lineEnds = { opened: vi.fn(), failed: vi.fn(), noted: vi.fn() };
    renderWithRefusalReaders(
      <VersionHistoryPanel
        versions={VERSIONS}
        record="preset paris"
        onRollback={() => Promise.reject(new Error('preset is conflicted'))}
        lineEnds={lineEnds}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Roll back to version 1' }));
    expect(lineEnds.opened).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Roll back' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(
      'preset is conflicted',
    );
    expect(lineEnds.failed).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Roll back to version 1' }));
    expect(screen.queryByText('preset is conflicted')).not.toBeInTheDocument();
  });

  it("tells a cancelled rollback's refusal to the page's line, not to the confirm opened since", async () => {
    const user = userEvent.setup();
    const lineEnds = { opened: vi.fn(), failed: vi.fn(), noted: vi.fn() };
    const rollback = deferred<undefined>();
    const refused = new Error('version 1 is refused');
    renderWithRefusalReaders(
      <VersionHistoryPanel
        versions={THREE}
        record="preset paris"
        onRollback={() => rollback.promise}
        lineEnds={lineEnds}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Roll back to version 1' }));
    await user.click(screen.getByRole('button', { name: 'Roll back' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Roll back to version 3' }));

    await act(async () => {
      rollback.reject(refused);
      await Promise.resolve();
    });
    expect(screen.getByRole('dialog')).toHaveTextContent('version 3');
    expect(screen.queryByText('version 1 is refused')).not.toBeInTheDocument();
    expect(lineEnds.failed.mock.calls).toEqual([
      [
        {
          error: refused,
          scope: 'roll back preset paris',
          about: 'roll back preset paris to version 1',
        },
      ],
    ]);
  });

  describe('a refused tags edit', () => {
    async function saveTags() {
      const lineEnds = { opened: vi.fn(), failed: vi.fn(), noted: vi.fn() };
      const edit = deferred<undefined>();
      const { unmount } = renderWithRefusalReaders(
        <VersionHistoryPanel
          versions={THREE}
          record="preset paris"
          onRollback={vi.fn()}
          onEditTags={() => edit.promise}
          lineEnds={lineEnds}
        />,
      );
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Edit tags for version 1' }));
      lineEnds.opened.mockClear();
      await user.click(screen.getByRole('button', { name: 'Save tags' }));
      expect(lineEnds.opened).toHaveBeenCalledTimes(1);
      const refused = new Error('the store is away');
      return {
        lineEnds,
        unmount,
        refused,
        refuse: () =>
          act(async () => {
            edit.reject(refused);
            await Promise.resolve();
          }),
      };
    }

    it('is said in its dialog alone while that stands', async () => {
      const { lineEnds, refuse } = await saveTags();
      await refuse();
      expect(within(screen.getByRole('dialog')).getByText('the store is away')).toBeInTheDocument();
      expect(lineEnds.failed).not.toHaveBeenCalled();
    });

    it("is the page's line's once the panel is gone", async () => {
      const { lineEnds, refuse, refused, unmount } = await saveTags();
      unmount();
      await refuse();
      expect(lineEnds.failed.mock.calls).toEqual([
        [
          {
            error: refused,
            scope: 'edit the tags of preset paris',
            about: 'edit the tags of preset paris version 1',
          },
        ],
      ]);
    });
  });

  it("ends the page's line where any of its dialogs opens", async () => {
    const user = userEvent.setup();
    const lineEnds = { opened: vi.fn(), failed: vi.fn(), noted: vi.fn() };
    render(
      <VersionHistoryPanel
        versions={taggedPair(['stable'])}
        record="preset paris"
        onRollback={vi.fn()}
        onEditTags={() => Promise.resolve()}
        lineEnds={lineEnds}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Edit tags for version 1' }));
    expect(lineEnds.opened).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Compare version 1' }));
    expect(lineEnds.opened).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Compare version 2' }));
    expect(lineEnds.opened).toHaveBeenCalledTimes(2);
  });

  it('arms Compare on the first click and opens a diff dialog on the second', async () => {
    const user = userEvent.setup();
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );

    // First click arms comparing-from v1. The NAME follows the label the button is
    // showing (WCAG 2.5.3): a control reading "Comparing…" named "Compare version 1"
    // is one a voice-control user cannot address by what they see. `Compare` is not
    // a substring of `Comparing`, so each of these queries matches one state only.
    await user.click(screen.getByRole('button', { name: 'Compare version 1' }));
    expect(screen.queryByRole('button', { name: 'Compare version 1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Comparing version 1' })).toHaveTextContent(
      'Comparing…',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Second click on another row opens the v1 → v2 diff dialog.
    await user.click(screen.getByRole('button', { name: 'Compare version 2' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('v1 compared with v2')).toBeInTheDocument();
    // The bodies differ only in fixed_kwargs.units → a single diff row at that path.
    expect(within(dialog).getByTestId('diff-row-fixed_kwargs.units')).toBeInTheDocument();
  });

  it('disarms Compare when the armed row is clicked again (no dialog)', async () => {
    const user = userEvent.setup();
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Compare version 1' }));
    // The armed control is still ENABLED — the disarm is a second click on it.
    const armed = screen.getByRole('button', { name: 'Comparing version 1' });
    expect(armed).toBeEnabled();
    await user.click(armed);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Compare version 1' })).toHaveTextContent('Compare');
  });

  it('shows a Tags column only when an entry carries tags OR onEditTags is provided', () => {
    // No tags and no onEditTags → no Tags column.
    const { rerender } = render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );
    expect(screen.queryByRole('columnheader', { name: 'Tags' })).toBeNull();

    // An entry carrying tags → the Tags column appears.
    const tagged = taggedPair(['stable']);
    rerender(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={tagged}
        onRollback={vi.fn()}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Tags' })).toBeInTheDocument();
    expect(screen.getByText('stable')).toBeInTheDocument();
  });

  it('shows the Tags column when onEditTags is provided even with no tags', () => {
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
        onEditTags={() => Promise.resolve()}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Tags' })).toBeInTheDocument();
  });

  it('opens an Edit-tags dialog seeded from the row tags and saves the new list', async () => {
    const user = userEvent.setup();
    const onEditTags = vi.fn().mockResolvedValue(undefined);
    const tagged = taggedPair(['stable']);
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={tagged}
        onRollback={vi.fn()}
        onEditTags={onEditTags}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Edit tags for version 1' }));
    const dialog = screen.getByRole('dialog');
    // Seeded from the row's tags: the existing chip has a Remove affordance.
    expect(within(dialog).getByRole('button', { name: 'Remove tag stable' })).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Tags'), 'reviewed');
    await user.click(within(dialog).getByRole('button', { name: 'Add tag' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save tags' }));

    expect(onEditTags).toHaveBeenCalledWith(1, ['stable', 'reviewed']);
  });

  it('renders a rejected Edit-tags save message verbatim and keeps the dialog open', async () => {
    const user = userEvent.setup();
    const onEditTags = vi.fn().mockRejectedValue(new Error('preset has no version 1'));
    const tagged = taggedPair(['stable']).slice(0, 1);
    renderWithRefusalReaders(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={tagged}
        onRollback={vi.fn()}
        onEditTags={onEditTags}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Edit tags for version 1' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save tags' }));

    expect(await screen.findByText('preset has no version 1')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('shows no Edit-tags affordance when onEditTags is omitted', () => {
    const tagged = taggedPair(['stable']).slice(0, 1);
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={tagged}
        onRollback={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: /Edit tags/ })).toBeNull();
  });

  it('hides EVERY mutation under readOnly, not only Rollback', () => {
    // `readOnly` is what a consumer reaches for to make history a read surface,
    // so a mutation left live under it is a mutation the consumer believes it
    // has already withdrawn.
    const tagged = taggedPair(['stable']).slice(0, 1);
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={tagged}
        onRollback={vi.fn()}
        onEditTags={vi.fn()}
        readOnly
      />,
    );
    expect(screen.queryByRole('button', { name: /Edit tags/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Roll back/ })).toBeNull();
    // The read surface itself stays: the list is still there to read.
    expect(screen.getByRole('button', { name: /View version 1/ })).toBeInTheDocument();
  });

  it('renders a body containing markup as escaped TEXT, never an element (XSS pin)', () => {
    const payload = '<script>alert(1)</script>';
    const { container } = render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={[{ version: 1, body: { note: payload }, is_current: true, created_at: 'now' }]}
        onRollback={vi.fn()}
      />,
    );
    expect(screen.getAllByText(/<script>alert\(1\)<\/script>/).length).toBeGreaterThan(0);
    expect(container.querySelector('script')).toBeNull();
  });

  it('states each row status as a mark PLUS a label, never color alone', () => {
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );

    const current = within(cellOf(2, 2)).getByText('Current');
    expect(current).toHaveClass('tai-status', 'tai-status-ok');
    expect(current.querySelector('svg')).not.toBeNull();

    const historical = within(cellOf(1, 2)).getByText('Historical');
    expect(historical).toHaveClass('tai-status', 'tai-status-pending');
    expect(historical.querySelector('svg')).not.toBeNull();
  });

  it('renders the version number and the timestamp in the machine voice', () => {
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );

    expect(cellOf(1, 0)).toHaveClass('tai-table-id');
    expect(cellOf(1, 0)).toHaveAttribute('data-numeric', 'true');
    expect(cellOf(1, 1)).toHaveClass('tai-mono');
    expect(screen.getByRole('columnheader', { name: 'Version' })).toHaveAttribute(
      'data-numeric',
      'true',
    );
  });

  it('scrolls the version table inside its own region and stacks the panel by class', () => {
    const { container } = render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );

    const panel = container.firstElementChild;
    expect(panel).toHaveClass('tai-stack');
    expect(panel?.getAttribute('style')).toBeNull();

    const table = screen.getByRole('table');
    expect(table.parentElement).toHaveClass('tai-scroll-region');
  });

  it('puts every dialog action row on the shared dialog-actions class', async () => {
    const user = userEvent.setup();
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Roll back to version 1' }));
    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' });
    expect(confirm.parentElement).toHaveClass('tai-dialog-actions');
  });

  it('renders the history and keeps every action name', () => {
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={taggedPair(['stable'])}
        onRollback={vi.fn()}
        onEditTags={() => Promise.resolve()}
      />,
    );

    expect(screen.getByText('Current')).toHaveClass('tai-status-ok');
    expect(screen.getByText('Version 2 body')).toHaveClass('tai-section-title');
    for (const name of [
      'View version 1',
      'Compare version 1',
      'Edit tags for version 1',
      'Roll back to version 1',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });
  it('names the body pane after the version it is showing', async () => {
    // The pane is a scroll region once it overflows. Left unnamed it announces
    // as "JSON", which is what every other pane in Studio would answer to — the
    // heading above it already says which version this one is.
    const user = userEvent.setup();
    const { container } = render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );

    const overflowPane = (): void => {
      const panes = container.querySelectorAll<HTMLElement>('.tai-code-block');
      for (const pane of panes) setElementOverflow(pane, true);
      act(() => {
        flushResizeObservers();
      });
    };

    overflowPane();
    expect(screen.getByRole('region', { name: 'Version 2 body' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View version 1' }));
    overflowPane();
    expect(screen.getByRole('region', { name: 'Version 1 body' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'JSON' })).toBeNull();
  });

  it('marks the highlighted version row, scrolled into view, and no other', () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
        highlightVersion={1}
      />,
    );
    const marked = screen.getByRole('button', { name: 'Roll back to version 1' }).closest('tr');
    expect(marked).toHaveAttribute('aria-current', 'true');
    expect(
      screen.getByRole('button', { name: 'Roll back to version 2' }).closest('tr'),
    ).not.toHaveAttribute('aria-current');
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    scrollIntoView.mockRestore();
  });

  it('marks no row without a highlighted version', () => {
    render(
      <VersionHistoryPanel
        record="preset paris"
        lineEnds={unheld}
        versions={VERSIONS}
        onRollback={vi.fn()}
      />,
    );
    expect(document.querySelector('tr[aria-current]')).toBeNull();
  });

  it('leaves the confirm opened since where a cancelled rollback lands', async () => {
    const user = userEvent.setup();
    const rollback = deferred<undefined>();
    render(
      <VersionHistoryPanel
        versions={THREE}
        record="preset paris"
        onRollback={() => rollback.promise}
        lineEnds={unheld}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Roll back to version 1' }));
    await user.click(screen.getByRole('button', { name: 'Roll back' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Roll back to version 3' }));

    await act(async () => {
      rollback.resolve(undefined);
      await Promise.resolve();
    });
    expect(screen.getByRole('dialog')).toHaveTextContent('version 3');
  });
});
