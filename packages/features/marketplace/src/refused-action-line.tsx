/**
 * The line of an install, update or uninstall refused once its dialog was gone. An
 * unconfigured install store reads as the muted off note, as beside the actions themselves,
 * and is said once where those already say it.
 */
import {
  FeatureDisabled,
  featureDisabledMessage,
  isFeatureDisabled,
  WriteFailure,
  type WriteFailureProps,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function RefusedActionLine({
  line,
  storeOffSaid = false,
}: {
  readonly line: Required<WriteFailureProps> | null;
  /** Whether the actions' own note on this view says the store is unconfigured. */
  readonly storeOffSaid?: boolean;
}): ReactNode {
  if (line === null) return null;
  const storeOff = isFeatureDisabled(line.error);
  if (storeOff && storeOffSaid) return null;
  return storeOff ? (
    <FeatureDisabled feature="Marketplace installs" message={featureDisabledMessage(line.error)} />
  ) : (
    <WriteFailure {...line} />
  );
}
