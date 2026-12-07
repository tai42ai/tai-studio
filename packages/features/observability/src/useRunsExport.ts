/**
 * The CSV export of the runs table: it downloads the filters' rows, and a refusal's text
 * belongs to the filters it was made under, so it goes when they change and one that
 * arrives after the change is not shown.
 */
import { downloadBlob, errorMessage, useApi } from '@tai42/studio-sdk';
import { hashKey } from '@tanstack/react-query';
import { useState } from 'react';

import { type RunsFilter, runsQuery } from './filters';
import { runsKey } from './keys';

interface ExportRefusal {
  /** The filters in view, as their listing's key. */
  readonly under: string;
  readonly text: string | null;
}

export interface RunsExport {
  /** The text of the refused export of the filters in view, or `null`. */
  readonly refusal: string | null;
  readonly exportCsv: () => void;
}

export function useRunsExport(filter: RunsFilter): RunsExport {
  const api = useApi();
  const under = hashKey(runsKey(filter));
  const [refusal, setRefusal] = useState<ExportRefusal>({ under, text: null });
  if (refusal.under !== under) setRefusal({ under, text: null });

  const show = (text: string | null): void => {
    setRefusal((current) => (current.under === under ? { under, text } : current));
  };
  const exportCsv = (): void => {
    show(null);
    api
      .exportRuns({ ...runsQuery(filter, new Date()), format: 'csv' })
      .then((blob) => {
        downloadBlob(blob, 'runs.csv');
      })
      .catch((error: unknown) => {
        show(errorMessage(error));
      });
  };
  return { refusal: refusal.under === under ? refusal.text : null, exportCsv };
}
