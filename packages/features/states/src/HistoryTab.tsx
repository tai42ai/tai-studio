/**
 * The History tab: the migrations a state's records went through
 * (`GET /api/states/{name}/migrations`), newest first, with the selected migration's jq
 * program read-only beneath the table. The newest is selected until a row is picked; each row's
 * version button is its keyboard way, and a click anywhere on the row picks it too.
 */
import type { StateDetail } from '@tai42/api-client';
import {
  Badge,
  Button,
  CodeBlock,
  EmptyState,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  openTargetProps,
  ScrollRegion,
  Skeleton,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { stateMigrationsKey } from './keys';
import { useRegisterStatesRead } from './useRegisterStatesRead';

/** Where the template sits in the document; a re-declare has no path. */
function AttachPath({ path }: { readonly path: readonly string[] | null }): ReactNode {
  if (path === null) return '—';
  return <span className="tai-mono">{path.length > 0 ? path.join(' / ') : '(root)'}</span>;
}

export function HistoryTab({ state }: { readonly state: StateDetail }): ReactNode {
  const api = useApi();
  // A migration's `to_version` names it: each one raises the state's schema version.
  const [picked, setPicked] = useState<number | null>(null);

  const query = useQuery({
    queryKey: stateMigrationsKey(state.name),
    queryFn: ({ signal }) => api.listStateMigrations(state.name, signal),
  });
  useRegisterStatesRead(query);

  if (query.isError && isFeatureDisabled(query.error)) {
    return <FeatureDisabled feature="States" message={featureDisabledMessage(query.error)} />;
  }
  if (query.isPending) return <Skeleton height={160} />;
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }

  const migrations = query.data;
  const selected = migrations.find((row) => row.to_version === picked) ?? migrations[0];
  if (selected === undefined) {
    return (
      <EmptyState
        title="No migrations"
        description="This state's schema has never been migrated."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
      <ScrollRegion label="Migrations">
        <Table>
          <THead>
            <TR>
              <TH>Version</TH>
              <TH numeric>Records</TH>
              <TH>Template</TH>
              <TH>Path</TH>
              <TH>Applied</TH>
              <TH>Door</TH>
              <TH>Actor</TH>
            </TR>
          </THead>
          <TBody>
            {migrations.map((row) => {
              const isSelected = row.to_version === selected.to_version;
              return (
                <TR
                  key={row.to_version}
                  selected={isSelected}
                  aria-current={isSelected ? 'true' : undefined}
                  {...openTargetProps({
                    onOpen: () => {
                      setPicked(row.to_version);
                    },
                  })}
                >
                  <TD>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setPicked(row.to_version);
                      }}
                    >
                      <span className="tai-mono">
                        {row.from_version} to {row.to_version}
                      </span>
                    </Button>
                  </TD>
                  <TD numeric>{row.records}</TD>
                  <TD>
                    {row.template === null ? '—' : <Badge variant="primary">{row.template}</Badge>}
                  </TD>
                  <TD>
                    <AttachPath path={row.path} />
                  </TD>
                  <TD>
                    <span title={row.applied_at}>{new Date(row.applied_at).toLocaleString()}</span>
                  </TD>
                  <TD>
                    <Badge variant="neutral">{row.door}</Badge>
                  </TD>
                  <TD>{row.actor ?? '—'}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </ScrollRegion>
      <ScrollRegion
        label={`Migration program ${String(selected.from_version)} to ${String(selected.to_version)}`}
        axis="vertical"
        style={{ maxHeight: '24rem', overflowY: 'auto' }}
        data-testid="migration-history-program"
      >
        <CodeBlock code={selected.program} language="jq" />
      </ScrollRegion>
    </div>
  );
}
