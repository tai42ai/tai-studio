/**
 * The profile diff review shared by the read-only diff dialog and the apply flow: the
 * recycle callout over the masked diff. The diff route carries REAL env values, so the
 * review masks every value — the key names and the recycle list are the actionable safety
 * information.
 */
import {
  Button,
  Dialog,
  errorMessage,
  ErrorState,
  JsonDiff,
  ScrollRegion,
  Spinner,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';

import { settingsProfileKey } from './keys';
import { maskedDiffSides, type ProfileDiff } from './profile-secrets';

const warnPanelStyle: CSSProperties = { margin: '0 0 var(--tai-space-3)' };

/** The callout of the keys that restart a worker. */
function RecycleCallout({ keys }: { readonly keys: readonly string[] }): ReactNode {
  if (keys.length === 0) return null;
  return (
    <p role="note" className="tai-warn-state" style={warnPanelStyle} data-testid="diff-recycle">
      These keys need a process recycle to take effect — applying orchestrates a rolling restart:{' '}
      <span className="tai-mono">{keys.join(', ')}</span>
    </p>
  );
}

/** What applying the profile would do: the restarts, then each key it adds, removes or changes. */
export function ProfileDiffReview({ diff }: { readonly diff: ProfileDiff }): ReactNode {
  const { before, after } = maskedDiffSides(diff);
  return (
    <div className="tai-stack">
      <RecycleCallout keys={diff.recycle_keys} />
      <ScrollRegion label="Profile diff">
        <JsonDiff before={before} after={after} />
      </ScrollRegion>
    </div>
  );
}

export function DiffDialog({
  name,
  onClose,
}: {
  readonly name: string;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const diffQuery = useQuery({
    queryKey: [...settingsProfileKey(name), 'diff'],
    queryFn: () => api.diffSettingsProfile(name),
  });

  let body: ReactNode;
  if (diffQuery.isPending) {
    body = <Spinner label="Computing diff" />;
  } else if (diffQuery.isLoadingError) {
    body = (
      <ErrorState
        message={errorMessage(diffQuery.error)}
        onRetry={() => void diffQuery.refetch()}
      />
    );
  } else {
    body = <ProfileDiffReview diff={diffQuery.data} />;
  }

  return (
    <Dialog
      title={`Diff — ${name}`}
      refreshReads={[diffQuery]}
      description="The saved profile compared with the live environment. Values are masked."
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <div className="tai-stack">
        {body}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button type="button" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
