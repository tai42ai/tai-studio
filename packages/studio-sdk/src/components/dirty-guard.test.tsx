import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { NavigationContextValue } from '../navigation';
import { NavigationProvider, useAppNavigate } from '../navigation';
import { DirtyGuardBoundary, GuardedTabs, useRegisterDirty } from './dirty-guard';

const navigation: NavigationContextValue = {
  navigate: vi.fn(),
  resolvePath: () => '/x',
  navigatePlugin: vi.fn(),
  resolvePluginPath: () => '/x',
};

function renderGuarded(ui: ReactNode): void {
  render(<NavigationProvider value={navigation}>{ui}</NavigationProvider>);
}

function DirtyPanel(): ReactNode {
  useRegisterDirty(true);
  return <div>dirty panel</div>;
}

function CleanPanel(): ReactNode {
  useRegisterDirty(false);
  return <div>clean panel</div>;
}

describe('GuardedTabs', () => {
  it('confirms before switching away from a dirty panel and completes on discard', async () => {
    const user = userEvent.setup();
    renderGuarded(
      <GuardedTabs
        items={[
          { value: 'a', label: 'A', content: <DirtyPanel /> },
          { value: 'b', label: 'B', content: <CleanPanel /> },
        ]}
      />,
    );

    expect(screen.getByText('dirty panel')).toBeInTheDocument();

    // The switch is held while the confirm is open — the dirty panel stays mounted.
    await user.click(screen.getByRole('tab', { name: 'B' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    expect(screen.getByText('dirty panel')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByText('clean panel')).toBeInTheDocument();
  });

  it('holds on the current panel when the discard is cancelled', async () => {
    const user = userEvent.setup();
    renderGuarded(
      <GuardedTabs
        items={[
          { value: 'a', label: 'A', content: <DirtyPanel /> },
          { value: 'b', label: 'B', content: <CleanPanel /> },
        ]}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'B' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('dirty panel')).toBeInTheDocument();
    expect(screen.queryByText('clean panel')).toBeNull();
  });

  it('switches freely when nothing is dirty', async () => {
    const user = userEvent.setup();
    renderGuarded(
      <GuardedTabs
        items={[
          { value: 'a', label: 'A', content: <CleanPanel /> },
          { value: 'b', label: 'B', content: <div>panel b</div> },
        ]}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'B' }));
    expect(await screen.findByText('panel b')).toBeInTheDocument();
    expect(screen.queryByText(/unsaved changes/)).toBeNull();
  });

  it("asks once for a guarded section's edits inside the tabs, on a switch and on leaving", async () => {
    const user = userEvent.setup();
    function Leave(): ReactNode {
      const go = useAppNavigate();
      return (
        <button
          type="button"
          onClick={() => {
            go('settings');
          }}
        >
          leave
        </button>
      );
    }
    renderGuarded(
      <>
        <Leave />
        <GuardedTabs
          items={[
            {
              value: 'a',
              label: 'A',
              content: (
                <DirtyGuardBoundary>
                  <DirtyPanel />
                </DirtyGuardBoundary>
              ),
            },
            { value: 'b', label: 'B', content: <CleanPanel /> },
          ]}
        />
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'leave' }));
    expect(await screen.findAllByText('Discard unsaved changes?')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(screen.queryByText('Discard unsaved changes?')).toBeNull();
    expect(navigation.navigate).toHaveBeenCalledWith('settings');

    await user.click(screen.getByRole('tab', { name: 'B' }));
    expect(await screen.findAllByText('Discard unsaved changes?')).toHaveLength(1);
    expect(screen.getByText('dirty panel')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByText('clean panel')).toBeInTheDocument();
    expect(screen.queryByText('Discard unsaved changes?')).toBeNull();

    // The section left with its tab, so nothing is guarded any more.
    await user.click(screen.getByRole('tab', { name: 'A' }));
    expect(await screen.findByText('dirty panel')).toBeInTheDocument();
  });
});
