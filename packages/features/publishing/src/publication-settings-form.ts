/** The settings a publication's page edits as one draft, and the body its save sends. */
import type { Publication, PublicationSettingsSave } from '@tai42/api-client';
import { isContentKind } from '@tai42/studio-sdk';

export interface SettingsDraft {
  /** The custom domain; empty for none. */
  readonly domain: string;
  /** A page kind's target. */
  readonly target: string;
  /** An app's sandbox profile; `null` for the deployment's default. */
  readonly sandboxProfile: string | null;
  readonly tools: readonly string[];
  /** The key the page's tools run as; empty for the owner's own account. */
  readonly runsAs: string;
}

/** The settings as they are stored. */
export function settingsDraft({ owner, runs_as, settings }: Publication): SettingsDraft {
  return {
    domain: settings.domain ?? '',
    target: settings.target ?? '',
    sandboxProfile: settings.sandbox_profile,
    tools: settings.tools,
    runsAs: runs_as === null || runs_as === owner ? '' : runs_as,
  };
}

export function draftChanged(draft: SettingsDraft, baseline: SettingsDraft): boolean {
  return JSON.stringify(draft) !== JSON.stringify(baseline);
}

/** Every setting the page of a `kind` shows; `runs_as` only where the page shows it. */
export function settingsBody(
  draft: SettingsDraft,
  kind: string,
  showsRunsAs: boolean,
): PublicationSettingsSave {
  const domain = draft.domain.trim();
  return {
    domain: domain === '' ? null : domain,
    tools: [...draft.tools],
    ...(isContentKind(kind) ? {} : { target: draft.target.trim() }),
    ...(kind === 'app' ? { sandbox_profile: draft.sandboxProfile } : {}),
    ...(showsRunsAs ? { runs_as: draft.runsAs === '' ? null : draft.runsAs } : {}),
  };
}
