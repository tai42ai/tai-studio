/**
 * Presets page — a master/detail surface over the single-tier presets API. The
 * left pane is the presets table (`PresetsList`); selecting a row sets `?preset=`
 * (shell-owned routing via `AppLink`), which drives the right-pane detail
 * (`PresetDetail`: record, active baked kwargs, version history, save-version,
 * rollback, delete). Mirrors the tools page's `?tool=` master/detail shape.
 */
import {
  AppLink,
  ArrowLeftIcon,
  Card,
  EmptyState,
  FailedRefreshBoundary,
  OwedCompletionLine,
  PageHeader,
  type PageProps,
  useBreakpoint,
  useDetailFocus,
  useOwedCompletion,
  useWriteLine,
  WriteFailure,
  WriteNotes,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { PresetDetail } from './PresetDetail';
import { PresetsList } from './PresetsList';

export function PresetsPage({ search }: PageProps<'presets'>): ReactNode {
  const selected = search.preset;
  const { isSinglePane } = useBreakpoint();
  // `list` shows the list full width; `detail` shows the split. Below 1024 it
  // collapses to the one pane the selection names.
  const pane = selected !== undefined ? 'detail' : 'list';
  // A write the server refused once its dialog is gone, or the notes a version change answered
  // with, stands under the header, on the preset the person is on when it lands.
  const { ends: lineEnds, line: refusalLine, notes } = useWriteLine(selected);
  // The text of a version change that landed with its cascades owed, until it is dismissed.
  const { say: sayOwed, line: owedLine } = useOwedCompletion();

  const { listRef, detailRef } = useDetailFocus(
    selected,
    (name) => `[aria-label="Open preset ${CSS.escape(name)}"]`,
  );

  return (
    <div className="tai-stack tai-stack-6" data-testid="presets-page">
      <PageHeader
        title="Presets"
        eyebrow="Capabilities"
        description="Named, versioned tool presets — a base tool with fixed kwargs baked in."
      />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      {notes === null ? null : <WriteNotes {...notes} />}
      <OwedCompletionLine {...owedLine} />

      <FailedRefreshBoundary noun="presets">
        <div className="tai-split" data-pane={pane}>
          <div className="tai-split-list" ref={listRef}>
            <PresetsList search={search} lineEnds={lineEnds} />
          </div>

          <div className="tai-split-detail">
            {isSinglePane && selected !== undefined ? (
              <AppLink
                to="presets"
                search={{ tags: search.tags, q: search.q }}
                className="tai-btn tai-btn-ghost"
              >
                <ArrowLeftIcon />
                Back
              </AppLink>
            ) : null}
            {selected !== undefined ? (
              <PresetDetail
                key={selected}
                name={selected}
                version={search.version}
                headingRef={detailRef}
                lineEnds={lineEnds}
                onOwed={sayOwed}
              />
            ) : (
              <Card>
                <EmptyState
                  title="No preset selected"
                  description="Choose a preset from the list to view its versions and manage it."
                />
              </Card>
            )}
          </div>
        </div>
      </FailedRefreshBoundary>
    </div>
  );
}
