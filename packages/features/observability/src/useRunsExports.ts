/**
 * The exports of the runs table, one per format: each downloads the filters' rows, and a failed
 * export's text belongs to the filters it was made under, so it goes when they change and one
 * that arrives after the change is not shown. An export is known as long as the component that
 * calls the hook stands, so the page calls it: the acts leave with the tab and while a trace is
 * open.
 */
import { downloadBlob, errorMessage, useApi } from '@tai42/studio-sdk';
import { hashKey } from '@tanstack/react-query';
import { useState } from 'react';

import { type RunsFilter, runsQuery } from './filters';
import { runsKey } from './keys';

/** A format the runs index exports. */
type RunsExportFormat = 'csv' | 'json';

interface ExportFailure {
  /** The filters in view, as their listing's key. */
  readonly under: string;
  readonly text: string | null;
}

interface RunsExport {
  /** The download runs, whatever filters are in view by now. */
  readonly exporting: boolean;
  /** The text of the failed export of the filters in view, or `null`. */
  readonly failureText: string | null;
  readonly start: () => void;
}

/** Each format's export. */
export type RunsExports = Readonly<Record<RunsExportFormat, RunsExport>>;

function useRunsExport(filter: RunsFilter, format: RunsExportFormat): RunsExport {
  const api = useApi();
  const under = hashKey(runsKey(filter));
  const [exporting, setExporting] = useState(false);
  const [failure, setFailure] = useState<ExportFailure>({ under, text: null });
  if (failure.under !== under) setFailure({ under, text: null });

  const show = (text: string | null): void => {
    setFailure((current) => (current.under === under ? { under, text } : current));
  };
  const download = async (): Promise<void> => {
    const blob = await api.exportRuns({ ...runsQuery(filter, new Date()), format });
    downloadBlob(blob, `runs.${format}`);
  };
  const start = (): void => {
    show(null);
    setExporting(true);
    download()
      .catch((error: unknown) => {
        show(errorMessage(error));
      })
      .finally(() => {
        setExporting(false);
      });
  };
  return { exporting, failureText: failure.under === under ? failure.text : null, start };
}

export function useRunsExports(filter: RunsFilter): RunsExports {
  return { csv: useRunsExport(filter, 'csv'), json: useRunsExport(filter, 'json') };
}
