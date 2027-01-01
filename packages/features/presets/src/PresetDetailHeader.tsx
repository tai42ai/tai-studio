/**
 * The preset detail header: the mono-typed name (with a Conflicted badge for a
 * quarantined record, and its visibility and Disabled badges) and the lifecycle action
 * cluster. The heading is the focus
 * target for the page's master/detail focus management (WCAG 2.4.3).
 */
import type { PresetDetail } from '@tai42/api-client';
import { Badge, OwnershipBadges } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode, Ref } from 'react';

import { type PresetActs, PresetDetailActions } from './PresetDetailActions';

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-4)',
  flexWrap: 'wrap',
};

const headingStyle: CSSProperties = {
  margin: 0,
  fontSize: 'var(--tai-text-lg)',
  fontFamily: 'var(--tai-font-mono)',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--tai-space-2)',
  overflowWrap: 'break-word',
};

export function PresetDetailHeader({
  preset,
  headingRef,
  ...acts
}: PresetActs & {
  readonly preset: PresetDetail;
  readonly headingRef?: Ref<HTMLHeadingElement>;
}): ReactNode {
  return (
    <header style={headerStyle}>
      <h2 ref={headingRef} tabIndex={-1} style={headingStyle}>
        {preset.name}
        {preset.conflicted ? <Badge variant="danger">Conflicted</Badge> : null}
        <OwnershipBadges sharedWith={preset.shared_with} enabled={preset.enabled} />
      </h2>
      <PresetDetailActions
        presetName={preset.name}
        conflicted={preset.conflicted}
        displaced={preset.displaced_from !== null}
        owner={preset.owner}
        {...acts}
      />
    </header>
  );
}
