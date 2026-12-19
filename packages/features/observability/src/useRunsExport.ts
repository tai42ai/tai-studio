/**
 * One format's export of the runs table: it downloads the filters' rows, and a failed export's
 * text belongs to the filters it was made under, so it goes when they change and one that
 * arrives after the change is not shown.
 */
import { downloadBlob, errorMessage, useApi } from '@tai42/studio-sdk';
import { hashKey } from '@tanstack/react-query';
import { useState } from 'react';

import { type RunsFilter, runsQuery } from './filters';
import { runsKey } from './keys';

/** A format the runs index exports. */
export type RunsExportFormat = 'csv' | 'json';

interface ExportFailure {
  /** The filters in view, as their listing's key. */
  readonly under: string;
  readonly text: string | null;
}

export interface RunsExport {
  /** The download runs, whatever filters are in view by now. */
  readonly exporting: boolean;
  /** The text of the failed export of the filters in view, or `null`. */
  readonly failureText: string | null;
  readonly start: () => void;
}

export function useRunsExport(filter: RunsFilter, format: RunsExportFormat): RunsExport {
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
