import { type ApiClient, ApiError, type BackupImportReport } from '@tai42/api-client';
import { pressHeld, refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { BackupTab } from './BackupTab';
import { fullProjection, renderWithProviders, scopedProjection } from './test-utils';
import { useBackupImport } from './use-backup-import';

function sectionsFixture(): { name: string; secret: boolean }[] {
  return [
    { name: 'manifest', secret: false },
    { name: 'env', secret: true },
    { name: 'access_control', secret: true },
  ];
}

function backupDoc(): unknown {
  return {
    version: 1,
    created_at: '2026-07-05T00:00:00Z',
    sections: { manifest: { mcp: [] }, env: { env: {} } },
  };
}

type Stub = Partial<Record<keyof ApiClient, unknown>>;
function stubClient(methods: Stub): ApiClient {
  return methods as unknown as ApiClient;
}
function baseStub(overrides: Stub = {}): ApiClient {
  return stubClient({
    listBackupSections: vi.fn(() => Promise.resolve(sectionsFixture())),
    ...overrides,
  });
}

async function uploadBackup(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  const input = screen.getByLabelText('Backup file');
  const file = new File([JSON.stringify(backupDoc())], 'backup.json', {
    type: 'application/json',
  });
  await user.upload(input, file);
}

let createObjectURL: Mock<typeof URL.createObjectURL>;

beforeEach(() => {
  createObjectURL = vi.fn(() => 'blob:mock');
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** A caller who may read the sections, and neither export nor import. */
const SECTIONS_ONLY = scopedProjection({
  routes: [{ path: '/api/backup/sections', methods: ['GET'] }],
});

/** The tab under the page's import. */
function BackupTabOnPage({ readOnly }: { readonly readOnly: boolean }): ReactNode {
  return <BackupTab readOnly={readOnly} backupImport={useBackupImport()} />;
}

describe('BackupTab', () => {
  it("keeps the sections and the chosen ones over a failed re-read, said on the screen's line", async () => {
    const user = userEvent.setup();
    let down = false;
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({
        listBackupSections: vi.fn(() =>
          down
            ? Promise.reject(new ApiError('sections down', 502))
            : Promise.resolve(sectionsFixture()),
        ),
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('checkbox', { name: 'env' }));
    down = true;
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh settings: sections down'),
    ).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'env' })).toBeChecked();
  });

  it('defaults secret sections unchecked and warns when one is checked', async () => {
    const user = userEvent.setup();
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub(),
      projection: fullProjection(),
    });

    expect(await screen.findByRole('checkbox', { name: 'manifest' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'env' })).not.toBeChecked();
    expect(screen.queryByText(/store it like a secret/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'env' }));
    const warning = await screen.findByText(/store it like a secret/i);
    expect(warning).toBeInTheDocument();
    // The panel is the design system's published warn surface, not a local formula:
    // hand-rolled copies drifted to three background recipes and two paddings. Only
    // the gap to what follows stays local. (jsdom evaluates no CSS — what is pinned
    // is which surface owns the styling.)
    expect(warning).toHaveClass('tai-warn-state');
    expect(warning.style.padding).toBe('');
    expect(warning.style.background).toBe('');
    expect(warning.style.border).toBe('');
  });

  it('exports the chosen sections and triggers a download', async () => {
    const user = userEvent.setup();
    const exported = { version: 1, created_at: '2026-07-05T00:00:00Z', sections: {}, errors: {} };
    const exportBackup = vi.fn(() =>
      Promise.resolve(new Blob([JSON.stringify(exported)], { type: 'application/json' })),
    );
    // Spy the anchor click so jsdom does not attempt (and log) a real navigation;
    // the download wiring is still asserted for real via the captured anchor.
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const appendChild = vi.spyOn(document.body, 'appendChild');
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ exportBackup }),
      projection: fullProjection(),
    });

    await screen.findByRole('checkbox', { name: 'manifest' });
    await user.click(screen.getByRole('button', { name: 'Export backup' }));

    await waitFor(() => {
      expect(exportBackup).toHaveBeenCalledWith(['manifest']);
    });
    const anchor = appendChild.mock.calls
      .map((call) => call[0])
      .find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
    expect(createObjectURL).toHaveBeenCalled();
    expect(anchor?.getAttribute('href')).toBe('blob:mock');
    expect(anchor?.download).toMatch(/^tai-backup-.*\.json$/);
  });

  it('keeps the focus on Export backup while the export runs, and asks for it once', async () => {
    const user = userEvent.setup();
    const exportBackup = vi.fn(() => new Promise<never>(() => undefined));
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ exportBackup }),
      projection: fullProjection(),
    });
    await screen.findByRole('checkbox', { name: 'manifest' });
    const button = screen.getByRole('button', { name: 'Export backup' });
    await user.click(button);
    await pressHeld(button);
    expect(exportBackup).toHaveBeenCalledTimes(1);
  });

  it('keeps the download and names each section the export dropped with its message', async () => {
    const user = userEvent.setup();
    const exported = {
      version: 1,
      created_at: '2026-07-05T00:00:00Z',
      sections: { manifest: {} },
      errors: {
        storage: "storage read failed: resource 'logo.png' could not be read",
        webhooks: 'webhook store unavailable',
      },
    };
    const exportBackup = vi.fn(() =>
      Promise.resolve(new Blob([JSON.stringify(exported)], { type: 'application/json' })),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ exportBackup }),
      projection: fullProjection(),
    });

    await screen.findByRole('checkbox', { name: 'manifest' });
    await user.click(screen.getByRole('button', { name: 'Export backup' }));

    const warning = await screen.findByTestId('export-section-errors');
    expect(createObjectURL).toHaveBeenCalled();
    expect(warning).toHaveAttribute('role', 'alert');
    expect(warning).toHaveClass('tai-warn-state');
    expect(
      within(warning).getByText('Backup downloaded, but 2 sections failed to export'),
    ).toBeInTheDocument();
    const storage = within(warning).getByTestId('export-error-storage');
    expect(within(storage).getByText('storage')).toBeInTheDocument();
    expect(
      within(storage).getByText("storage read failed: resource 'logo.png' could not be read"),
    ).toBeInTheDocument();
    const webhooks = within(warning).getByTestId('export-error-webhooks');
    expect(within(webhooks).getByText('webhook store unavailable')).toBeInTheDocument();
  });

  it('renders the import report with highlighted error rows', async () => {
    const user = userEvent.setup();
    const report: BackupImportReport = {
      ok: true,
      sections: {
        manifest: {
          span_release_error: null,
          roll_deferred: false,
          roll_deferred_to: null,
          created: 1,
          updated: 0,
          skipped: 0,
          errors: [],
          notes: [],
          details: {},
          fanout: null,
          recycle: null,
          awaiting_respawn: [],
        },
        env: {
          span_release_error: null,
          roll_deferred: false,
          roll_deferred_to: null,
          created: 0,
          updated: 0,
          skipped: 1,
          errors: ['env var rejected'],
          notes: [],
          details: {},
          fanout: null,
          recycle: null,
          awaiting_respawn: [],
        },
      },
    };
    const importBackup = vi.fn().mockResolvedValue(report);
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ importBackup }),
      projection: fullProjection(),
    });

    await screen.findByRole('button', { name: 'Choose backup file' });
    await uploadBackup(user);
    await user.click(await screen.findByRole('button', { name: 'Import selected' }));

    const errorRow = await screen.findByTestId('report-row-env');
    // Every table is inside a `ScrollRegion`: a bare table on a 320 px page
    // widens the document instead of scrolling inside its own box.
    for (const table of document.querySelectorAll('table')) {
      expect(table.closest('.tai-scroll-region')).not.toBeNull();
    }
    expect(within(errorRow).getByText('env var rejected')).toBeInTheDocument();
    expect(screen.getByTestId('report-row-manifest')).toBeInTheDocument();
  });

  it('escapes untrusted per-section error strings', async () => {
    const user = userEvent.setup();
    const report: BackupImportReport = {
      ok: false,
      sections: {
        env: {
          span_release_error: null,
          roll_deferred: false,
          roll_deferred_to: null,
          created: 0,
          updated: 0,
          skipped: 0,
          errors: ['<img src=x onerror=alert(1)>'],
          notes: [],
          details: {},
          fanout: null,
          recycle: null,
          awaiting_respawn: [],
        },
      },
    };
    const importBackup = vi.fn().mockResolvedValue(report);
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ importBackup }),
      projection: fullProjection(),
    });

    await screen.findByRole('button', { name: 'Choose backup file' });
    await uploadBackup(user);
    await user.click(await screen.findByRole('button', { name: 'Import selected' }));

    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img[onerror]')).toBeNull();
  });

  it('raises a loud failure banner when the report is not ok', async () => {
    const user = userEvent.setup();
    const report: BackupImportReport = {
      ok: false,
      sections: {
        env: {
          span_release_error: null,
          roll_deferred: false,
          roll_deferred_to: null,
          created: 0,
          updated: 0,
          skipped: 0,
          errors: ['boom'],
          notes: [],
          details: {},
          fanout: null,
          recycle: null,
          awaiting_respawn: [],
        },
      },
    };
    const importBackup = vi.fn().mockResolvedValue(report);
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ importBackup }),
      projection: fullProjection(),
    });

    await screen.findByRole('button', { name: 'Choose backup file' });
    await uploadBackup(user);
    await user.click(await screen.findByRole('button', { name: 'Import selected' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Import failed');
  });

  it('renders a restore recycle roll and the workers it leaves awaiting a respawn', async () => {
    const user = userEvent.setup();
    const report: BackupImportReport = {
      ok: true,
      sections: {
        env: {
          span_release_error: null,
          roll_deferred: false,
          roll_deferred_to: null,
          created: 0,
          updated: 1,
          skipped: 0,
          errors: [],
          notes: [],
          details: {},
          fanout: {
            mode: 'fleet',
            op: 'reload_config',
            reachable: true,
            local_only: false,
            results: [
              {
                name: 'serve-1',
                outcome: 'applied',
                payload: {
                  status: 'ok',
                  env_keys: 1,
                  awaiting_respawn: ['BACKEND_MANIFEST_KEY'],
                },
                error: null,
                detail: null,
              },
            ],
            error: null,
          },
          recycle: {
            recycle: [
              {
                name: 'backend-1',
                kind: 'backend',
                status: 'timed-out',
                generation_before: 1,
                keys: ['BACKEND_MANIFEST_KEY'],
                detail: 'old life still present after 30s',
              },
            ],
            skipped: [],
            fresh: [],
            recycle_stopped: {
              kind: 'backend',
              name: 'backend-1',
              detail: 'old life still present after 30s',
            },
          },
          awaiting_respawn: [
            { name: 'backend-1', keys: ['BACKEND_MANIFEST_KEY'] },
            { name: 'serve-1', keys: ['BACKEND_MANIFEST_KEY'] },
          ],
        },
      },
    };
    const importBackup = vi.fn().mockResolvedValue(report);
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ importBackup }),
      projection: fullProjection(),
    });

    await screen.findByRole('button', { name: 'Choose backup file' });
    await uploadBackup(user);
    await user.click(await screen.findByRole('button', { name: 'Import selected' }));

    const roll = await screen.findByTestId('report-fleet-env');
    expect(within(roll).getByText('timed-out')).toBeInTheDocument();
    expect(
      within(roll).getByText(
        'Some changed settings take effect only in a fresh worker process, so the fleet restarts the workers that need it, one at a time.',
      ),
    ).toBeInTheDocument();
    const awaiting = screen.getByText(/^2 workers need a restart to apply some settings —/);
    expect(awaiting).toHaveTextContent('2 workers need a restart to apply some settings — env');
    const panel = awaiting.closest('[role="status"]');
    expect(panel).not.toBeNull();
    expect(within(panel as HTMLElement).getByText('serve-1')).toBeInTheDocument();
    expect(within(panel as HTMLElement).getByText('backend-1')).toBeInTheDocument();
  });

  it('renders no restart list when the restore leaves no worker awaiting a respawn', async () => {
    const user = userEvent.setup();
    const report: BackupImportReport = {
      ok: true,
      sections: {
        env: {
          span_release_error: null,
          roll_deferred: false,
          roll_deferred_to: null,
          created: 0,
          updated: 1,
          skipped: 0,
          errors: [],
          notes: [],
          details: {},
          fanout: {
            mode: 'fleet',
            op: 'reload_config',
            reachable: true,
            local_only: false,
            results: [],
            error: null,
          },
          recycle: {
            recycle: [
              {
                detail: null,
                name: 'backend-1',
                kind: 'backend',
                status: 'recycled',
                generation_before: 1,
                keys: ['BACKEND_MANIFEST_KEY'],
              },
              {
                detail: null,
                name: 'serve-1',
                kind: 'serve',
                status: 'self-deferred',
                generation_before: 2,
                keys: ['BACKEND_MANIFEST_KEY'],
              },
            ],
            skipped: [],
            fresh: [{ name: 'backend-1', kind: 'backend', generation: 2 }],
            recycle_stopped: null,
          },
          awaiting_respawn: [],
        },
      },
    };
    const importBackup = vi.fn().mockResolvedValue(report);
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ importBackup }),
      projection: fullProjection(),
    });

    await screen.findByRole('button', { name: 'Choose backup file' });
    await uploadBackup(user);
    await user.click(await screen.findByRole('button', { name: 'Import selected' }));

    const roll = await screen.findByTestId('report-fleet-env');
    expect(
      within(roll).getByText(
        'restarts once its own in-flight change has replied, which this report cannot confirm',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/need(s)? a restart to apply some settings/)).not.toBeInTheDocument();
  });

  it('does not list a worker the section\u2019s roll recycled, past the section\u2019s skipped count', async () => {
    const user = userEvent.setup();
    const report = {
      ok: true,
      sections: {
        env: {
          span_release_error: null,
          roll_deferred: false,
          roll_deferred_to: null,
          created: 0,
          updated: 1,
          skipped: 3,
          errors: [],
          notes: [],
          details: {},
          fanout: {
            mode: 'fleet',
            op: 'reload_config',
            reachable: true,
            local_only: false,
            results: [
              {
                name: 'backend-1',
                outcome: 'timed_out',
                payload: null,
                error: null,
                detail: 'no reply in time',
              },
            ],
            error: null,
          },
          recycle: {
            recycle: [
              {
                detail: null,
                name: 'backend-1',
                kind: 'backend',
                status: 'recycled',
                generation_before: 1,
                keys: ['BACKEND_MANIFEST_KEY'],
              },
            ],
            skipped: [],
            fresh: [{ name: 'backend-1', kind: 'backend', generation: 2 }],
            recycle_stopped: null,
          },
          awaiting_respawn: [],
        },
      },
    };
    const importBackup = vi.fn().mockResolvedValue(report);
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ importBackup }),
      projection: fullProjection(),
    });

    await screen.findByRole('button', { name: 'Choose backup file' });
    await uploadBackup(user);
    await user.click(await screen.findByRole('button', { name: 'Import selected' }));

    const roll = await screen.findByTestId('report-fleet-env');
    expect(within(roll).getByTestId('apply-recycle')).toHaveTextContent('life 1 to 2');
    expect(within(roll).queryByText(/did not converge/)).toBeNull();
  });

  it.each([
    ['a caller who may export', fullProjection(), false],
    ['a caller who may export, on a read-only deployment', fullProjection(), true],
    ['a caller who may not', SECTIONS_ONLY, false],
    ['a caller who may not, on a read-only deployment', SECTIONS_ONLY, true],
  ])(
    'says in the Export card that published files are apart, to %s',
    async (_who, projection, readOnly) => {
      renderWithProviders(<BackupTabOnPage readOnly={readOnly} />, {
        client: baseStub(),
        projection,
      });

      const heading = await screen.findByRole('heading', { name: 'Export' });
      const notes = screen
        .getAllByRole('note')
        .filter((note) => note.parentElement === heading.parentElement);
      expect(notes).toHaveLength(1);
      expect(notes[0]).toHaveTextContent(
        /^Published files are not in this document\. Export and import them with tai backup export-files and tai backup import-files\.$/,
      );
    },
  );

  it('fronts the import surface with a danger-zone note and a danger restore button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub(),
      projection: fullProjection(),
    });

    // A restore changes live config and cannot be undone, so the import surface wears the
    // danger ground: the note is up front, before any file is chosen.
    expect(
      await screen.findByText(
        'A restore changes this deployment\u2019s configuration and cannot be undone. The manifest and the environment values in a backup are applied whichever way you choose below.',
      ),
    ).toBeInTheDocument();

    await uploadBackup(user);
    // The restore action itself is a danger button, not the neutral primary it was.
    const restore = await screen.findByRole('button', { name: 'Import selected' });
    expect(restore).toHaveClass('tai-btn-danger');
  });

  it('hides the danger zone in read-only mode', async () => {
    renderWithProviders(<BackupTabOnPage readOnly />, {
      client: baseStub(),
      projection: fullProjection(),
    });

    // The read-only note replaces the import controls, so no destructive surface renders.
    expect(await screen.findByText(/read-only for this deployment/i)).toBeInTheDocument();
    expect(screen.queryByText(/A restore changes this deployment/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import selected' })).not.toBeInTheDocument();
  });

  it('surfaces malformed JSON loudly and does not import', async () => {
    const user = userEvent.setup();
    const importBackup = vi.fn();
    renderWithProviders(<BackupTabOnPage readOnly={false} />, {
      client: baseStub({ importBackup }),
      projection: fullProjection(),
    });

    await screen.findByRole('button', { name: 'Choose backup file' });
    const input = screen.getByLabelText('Backup file');
    await user.upload(input, new File(['{not json'], 'bad.json', { type: 'application/json' }));

    expect(await screen.findByText(/not valid JSON/i)).toBeInTheDocument();
    expect(importBackup).not.toHaveBeenCalled();
  });

  describe('the admin-only export and import doors', () => {
    it('lists the sections and names both admin actions to a caller without them', async () => {
      renderWithProviders(<BackupTabOnPage readOnly />, {
        client: baseStub(),
        projection: SECTIONS_ONLY,
      });

      const exportNote = await screen.findByText('Exporting a backup is an admin action.');
      expect(exportNote).toHaveAttribute('role', 'status');
      const importNote = screen.getByText('Importing a backup is an admin action.');
      expect(importNote).toHaveAttribute('role', 'status');

      const list = screen.getByRole('list');
      for (const name of ['manifest', 'env', 'access_control']) {
        expect(within(list).getByText(name)).toBeInTheDocument();
      }
      expect(within(list).getAllByText('secret')).toHaveLength(2);

      expect(screen.queryByRole('button', { name: 'Export backup' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Choose backup file' })).not.toBeInTheDocument();
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      expect(screen.queryByText(/read-only for this deployment/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/A restore changes this deployment/i)).not.toBeInTheDocument();
    });

    it('keeps export and shows the mode sentence to an admin on a read-only deployment', async () => {
      renderWithProviders(<BackupTabOnPage readOnly />, {
        client: baseStub(),
        projection: fullProjection(),
      });

      expect(await screen.findByText(/read-only for this deployment/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Export backup' })).toBeInTheDocument();
      expect(screen.queryByText(/is an admin action/)).not.toBeInTheDocument();
    });

    it('shows both actions to an admin on a writable deployment', async () => {
      renderWithProviders(<BackupTabOnPage readOnly={false} />, {
        client: baseStub(),
        projection: fullProjection(),
      });

      expect(await screen.findByRole('button', { name: 'Export backup' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Choose backup file' })).toBeInTheDocument();
      expect(screen.queryByText(/is an admin action/)).not.toBeInTheDocument();
    });
  });
});
