/**
 * The Backup tab: export selected sections of the deployment to a JSON file and
 * restore them from a previously exported file.
 *
 * Export: a checkbox per available section (`listBackupSections`). Secret
 * sections default UNCHECKED with a warning; checking one shows a plain "this
 * file will contain secrets" note (the manifest gets a softer note). Export
 * downloads the returned blob as a file, then reads the document's `errors` map:
 * each section whose exporter failed is absent from the file and is named, with
 * its message, in a warning under the export controls.
 *
 * Import: pick a file, parse it (loud on malformed JSON / wrong shape), choose
 * which of its sections to restore and whether a record already here is kept (chosen
 * at first) or overwritten, then import. The per-section report
 * (created / updated / skipped / errors / notes) renders in a table with error rows
 * highlighted; `ok: false` raises a loud failure banner. The import is the page's
 * (`useBackupImport`): its dialog holds the page while it runs and shows the API keys an
 * `access_control` restore minted, and its report outlives a tab switch.
 *
 * Export and import are admin actions, each checked on its own door through
 * `useCanWrite`. A caller who reads the sections without them sees the sections
 * listed and, in place of each action, a status line naming the access it needs. A
 * read-only deployment blocks import for an admin; export stays available.
 *
 * SAFETY: the backup file is operator-uploaded and fully untrusted, so EVERY
 * report field — including per-section error strings (import and export) — renders as
 * ESCAPED text through the design-system components, never an HTML sink.
 */
import type { BackupImportReport } from '@tai42/api-client';
import { apiRoutes, schemas, summarizeFleetFanout } from '@tai42/api-client';
import {
  AlertTriangleIcon,
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FleetOutcomeReport,
  ScrollRegion,
  Spinner,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useApi,
  useCanWrite,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useRef, useState } from 'react';

import { headingStyle, noteStyle } from './backup-styles';
import { ExportCard, ExportSectionList } from './BackupExportCard';
import { BackupRestoreForm, type PickedBackup } from './BackupRestoreForm';
import { backupSectionsKey } from './keys';
import { skippedCount } from './skipped-count';
import type { BackupImport } from './use-backup-import';

const stackStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-4)',
};

// A destructive-action surface: a restore changes live config and cannot be undone, so it
// wears the design system's error ground — err-tint, err-text ink, and the
// alert-triangle mark carrying the severity alongside the colour (never colour
// alone). Shared by the top-of-import danger-zone note and the failure banner.
const dangerPanelStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 'var(--tai-space-2)',
  margin: '0 0 var(--tai-space-3)',
  padding: 'var(--tai-space-3)',
  borderRadius: 'var(--tai-radius-md)',
  border: '1px solid var(--tai-color-err-text)',
  background: 'var(--tai-color-err-tint)',
  color: 'var(--tai-color-err-text)',
  fontSize: 'var(--tai-text-sm)',
};

const failureBannerStyle: CSSProperties = {
  ...dangerPanelStyle,
  fontWeight: 600,
};

const reportListStyle: CSSProperties = {
  margin: 0,
  paddingLeft: 'var(--tai-space-4)',
  fontSize: 'var(--tai-text-sm)',
};

// -- import ------------------------------------------------------------------

/** One cell of a section's lines, a line per item, or a dash where it has none. */
function ReportLines({
  lines,
  color,
}: {
  readonly lines: readonly string[];
  readonly color?: string;
}): ReactNode {
  if (lines.length === 0) return <span style={{ color: 'var(--tai-color-text-muted)' }}>—</span>;
  return (
    <ul style={{ ...reportListStyle, color }}>
      {lines.map((line, index) => (
        <li key={index}>{line}</li>
      ))}
    </ul>
  );
}

function ImportReportTable({ report }: { readonly report: BackupImportReport }): ReactNode {
  const entries = Object.entries(report.sections);
  // A section whose restore broadcast (the `manifest` and `env` reloads, the templates
  // cache eviction) carries a fleet fan-out, and one whose env change moved a recycle-class key
  // a roll; each section reports its own fleet outcome.
  const fleetOutcomes = entries
    .map(([name, section]) => ({
      name,
      summary: summarizeFleetFanout(section),
      recycle: section.recycle,
    }))
    .filter((entry) => entry.summary !== null || entry.recycle !== null);

  return (
    <div>
      {report.ok ? null : (
        <p role="alert" style={failureBannerStyle}>
          <AlertTriangleIcon />
          <span>Import failed — one or more sections reported errors. See the report below.</span>
        </p>
      )}
      <ScrollRegion label="Import report">
        <Table>
          <THead>
            <TR>
              <TH>Section</TH>
              <TH numeric>Created</TH>
              <TH numeric>Updated</TH>
              <TH numeric>Skipped</TH>
              <TH>Errors</TH>
              <TH>Notes</TH>
            </TR>
          </THead>
          <TBody>
            {entries.map(([name, section]) => {
              const hasErrors = section.errors.length > 0;
              return (
                <TR
                  key={name}
                  data-testid={`report-row-${name}`}
                  style={hasErrors ? { background: 'var(--tai-color-err-tint)' } : undefined}
                >
                  <TD className="tai-mono">{name}</TD>
                  <TD numeric>{section.created}</TD>
                  <TD numeric>{section.updated}</TD>
                  <TD numeric>{skippedCount(section)}</TD>
                  <TD>
                    <ReportLines lines={section.errors} color="var(--tai-color-err-text)" />
                  </TD>
                  <TD>
                    <ReportLines lines={section.notes} />
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </ScrollRegion>

      {fleetOutcomes.map((entry) => (
        <div
          key={entry.name}
          data-testid={`report-fleet-${entry.name}`}
          style={{ marginTop: 'var(--tai-space-3)' }}
        >
          <FleetOutcomeReport summary={entry.summary} recycle={entry.recycle} scope={entry.name} />
        </div>
      ))}
    </div>
  );
}

function ImportCard({
  readOnly,
  canImport,
  backupImport,
}: {
  readonly readOnly: boolean;
  readonly canImport: boolean;
  readonly backupImport: BackupImport;
}): ReactNode {
  const fileInputRef = useRef<HTMLInputElement>(null);
  // `pick` counts the picked files: each starts its own form.
  const [picked, setPicked] = useState<(PickedBackup & { readonly pick: number }) | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const onFileChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    setParseError(null);
    backupImport.reset();
    void file.text().then(
      (text) => {
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          setParseError('The selected file is not valid JSON.');
          setPicked(null);
          return;
        }
        const parsed = schemas.backupDocument.safeParse(raw);
        if (!parsed.success) {
          setParseError('The selected file is not a valid backup document.');
          setPicked(null);
          return;
        }
        const sections = Object.keys(parsed.data.sections);
        setPicked((last) => ({ document: raw, sections, pick: (last?.pick ?? 0) + 1 }));
      },
      (error: unknown) => {
        setParseError(errorMessage(error));
        setPicked(null);
      },
    );
  };

  return (
    <Card>
      <h3 style={headingStyle}>Import</h3>

      {!canImport ? (
        <p role="status" style={noteStyle}>
          Importing a backup is an admin action.
        </p>
      ) : readOnly ? (
        <p role="note" style={noteStyle}>
          Configuration is read-only for this deployment. Backups cannot be imported here.
        </p>
      ) : (
        <>
          {/* A restore changes live deployment config and cannot be undone, so the
              whole import surface is fronted by the danger ground: the alert mark plus
              err-text on the err-tint, and the restore action itself is a danger button. */}
          <p style={dangerPanelStyle}>
            <AlertTriangleIcon />
            <span>
              A restore changes this deployment&rsquo;s configuration and cannot be undone. The
              manifest and the environment values in a backup are applied whichever way you choose
              below.
            </span>
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            aria-label="Backup file"
            style={{ display: 'none' }}
            onChange={onFileChange}
          />
          <Button
            type="button"
            onClick={() => {
              fileInputRef.current?.click();
            }}
          >
            Choose backup file
          </Button>

          {parseError !== null ? (
            <div style={{ marginTop: 'var(--tai-space-3)' }}>
              <ErrorState message={parseError} />
            </div>
          ) : null}

          {picked !== null ? (
            <BackupRestoreForm key={picked.pick} backup={picked} backupImport={backupImport} />
          ) : null}
          {backupImport.isError ? (
            <div style={{ marginTop: 'var(--tai-space-3)' }}>
              <ErrorState message={errorMessage(backupImport.error)} />
            </div>
          ) : null}
        </>
      )}

      {backupImport.data !== undefined ? (
        <div style={{ marginTop: 'var(--tai-space-4)' }}>
          <ImportReportTable report={backupImport.data} />
        </div>
      ) : null}
    </Card>
  );
}

// -- main --------------------------------------------------------------------

export interface BackupTabProps {
  readonly readOnly: boolean;
  /** The page's import, whose run and report outlive the tab. */
  readonly backupImport: BackupImport;
}

export function BackupTab({ readOnly, backupImport }: BackupTabProps): ReactNode {
  const api = useApi();
  const canExport = useCanWrite(apiRoutes.post_api_backup_export.path);
  const canImport = useCanWrite(apiRoutes.post_api_backup_import.path);

  const sectionsQuery = useQuery({
    queryKey: backupSectionsKey,
    queryFn: ({ signal }) => api.listBackupSections(signal),
  });

  useRegisterRefreshableRead(sectionsQuery);

  if (sectionsQuery.isLoadingError) {
    return (
      <ErrorState
        message={errorMessage(sectionsQuery.error)}
        onRetry={() => {
          void sectionsQuery.refetch();
        }}
      />
    );
  }
  if (sectionsQuery.isPending) {
    return <Spinner label="Loading backup sections" />;
  }

  const sections = sectionsQuery.data;

  return (
    <div style={stackStyle}>
      {sections.length === 0 ? (
        <Card>
          <EmptyState
            title="No backup sections"
            description="This deployment exposes no backup sections."
          />
        </Card>
      ) : canExport ? (
        <ExportCard sections={sections} />
      ) : (
        <ExportSectionList sections={sections} />
      )}
      <ImportCard readOnly={readOnly} canImport={canImport} backupImport={backupImport} />
    </div>
  );
}
