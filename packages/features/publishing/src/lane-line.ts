/** The line an app's page says of a lane: what its sandbox is doing and what the next visit does. */
import type { PublicationAppLane } from '@tai42/api-client';
import { EMPTY_PLACEHOLDER, formatTimestamp } from '@tai42/studio-sdk';

/** A lane holds its version when its sandbox was last brought up on it, with the saved profile. */
function holdsItsVersion(lane: PublicationAppLane, savedProfile: string | null): boolean {
  return lane.held_version === lane.version && lane.held_profile === savedProfile;
}

function upLine(lane: PublicationAppLane, savedProfile: string | null): string {
  const startedAt = formatTimestamp(lane.started_at);
  if (holdsItsVersion(lane, savedProfile)) return `Up since ${startedAt}.`;
  const held = String(lane.held_version ?? EMPTY_PLACEHOLDER);
  return `Up on v${held} since ${startedAt}; the next visit restarts it.`;
}

function failedLine(lane: PublicationAppLane, savedProfile: string | null): string {
  const next = holdsItsVersion(lane, savedProfile) ? 'tries again' : 'restarts it';
  const error = lane.start_error ?? EMPTY_PLACEHOLDER;
  return `Failed at ${formatTimestamp(lane.started_at)}: ${error}. The next visit ${next}.`;
}

/** The line of a lane under the sandbox profile the settings name; `noVersion` is said while it has none. */
export function laneLine(
  lane: PublicationAppLane,
  savedProfile: string | null,
  noVersion: string,
): string {
  switch (lane.state) {
    case 'nothing published':
      return noVersion;
    case 'asleep':
      return 'Asleep. The next visit starts it.';
    case 'starting':
      return 'Starting…';
    case 'up':
      return upLine(lane, savedProfile);
    case 'failed':
      return failedLine(lane, savedProfile);
  }
}
