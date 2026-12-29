/**
 * States page — the master/detail surface over the subject-keyed state store. The
 * left pane is the states table (`StatesList`); selecting a row sets `?state=`
 * (shell-owned routing via `AppLink`), which drives the right-pane detail
 * (`StateDetail`: the Declaration / Templates / Records / Consumers tabs). Adding
 * `?subject=` + `?target=` opens one subject's record page (`RecordPage`) in place of
 * the tabs. Mirrors the presets page's `?preset=` master/detail shape.
 *
 * The whole surface reads OFF proactively: a deployment with no state store reports
 * the `states` kind `off`, so the page shows the muted `FeatureDisabled` note instead
 * of a list whose every read is empty and every write refuses. With the feature on, the
 * pending-saves card sits under the header on every view, below the line of a write refused
 * after its dialog was gone.
 */
import {
  Card,
  EmptyState,
  FailedRefreshBoundary,
  FeatureDisabled,
  PageHeader,
  type PageProps,
  useFeatureOff,
  useFeatureOffMessage,
  useWriteLine,
  WriteFailure,
} from '@tai42/studio-sdk';
import { type ReactNode, useMemo } from 'react';

import { PendingSavesCard } from './PendingSavesCard';
import { RecordPage } from './RecordPage';
import { StateDetail } from './StateDetail';
import { StatesList } from './StatesList';
import { StateTemplateDetail } from './StateTemplateDetail';

export function StatesPage({ search }: PageProps<'states'>): ReactNode {
  const selected = search.state;
  const templateName = search.template;
  const recordMode = selected !== undefined && search.subject !== undefined;
  const pane = selected !== undefined ? 'detail' : 'list';
  const { state, template, subject, target } = search;
  const view = useMemo(
    () => ({ state, template, subject, target }),
    [state, template, subject, target],
  );
  // A write refused once its dialog is gone stands under the header.
  const { ends: writeEnds, line: writeLine } = useWriteLine(view);

  // Proactive OFF read off the kind-status table (no write is attempted here): the
  // server's own `detail` line is the remediation message. OFF is a state, not an error.
  const off = useFeatureOff('states');
  const offMessage = useFeatureOffMessage('states');

  return (
    <div className="tai-stack tai-stack-6" data-testid="states-page">
      <PageHeader
        title="States"
        eyebrow="Activity"
        description="A state is a declared JSON document kept per subject and checked against its schema on every write. A preset, conversation route, hook or schedule that binds a state reads the record into the run's input before the run and writes the result back after it; plugins and the API write records too, and you can edit one here. Each state's Consumers tab lists what binds it."
      />

      {writeLine === null ? null : <WriteFailure {...writeLine} />}

      <FailedRefreshBoundary noun="states">
        {off && offMessage !== null ? null : <PendingSavesCard writeEnds={writeEnds} />}

        {off && offMessage !== null ? (
          <Card>
            <FeatureDisabled feature="States" message={offMessage} />
          </Card>
        ) : templateName !== undefined ? (
          <StateTemplateDetail key={templateName} name={templateName} writeEnds={writeEnds} />
        ) : recordMode ? (
          <RecordPage
            stateName={selected}
            subjectParam={search.subject}
            targetParam={search.target}
            writeEnds={writeEnds}
          />
        ) : (
          <div className="tai-split" data-pane={pane}>
            <div className="tai-split-list">
              <StatesList selected={selected} writeEnds={writeEnds} />
            </div>

            <div className="tai-split-detail">
              {selected !== undefined ? (
                <StateDetail
                  key={selected}
                  name={selected}
                  tab={search.tab}
                  writeEnds={writeEnds}
                />
              ) : (
                <Card>
                  <EmptyState
                    title="No state selected"
                    description="Choose a state from the list to view its declaration, templates, records and consumers."
                  />
                </Card>
              )}
            </div>
          </div>
        )}
      </FailedRefreshBoundary>
    </div>
  );
}
