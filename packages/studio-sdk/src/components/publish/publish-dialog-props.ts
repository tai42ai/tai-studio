/** What a publish dialog is handed: where the content comes from, and its reads and writes. */
import type {
  MeLimits,
  Publication,
  PublicationListing,
  PublishedVersion,
  PublishingFacts,
  VersionPublish,
  VersionUploadBody,
} from '@tai42/api-client';

import type { WriteLineEnds } from '../../hooks/useWriteLine';
import type { ListReadFlags } from '../named-list-picker';

/**
 * Where a publish takes its content: a path of a session's workspace (`''` its root), opened on
 * `path` and editable; one stored file or folder; or an upload or a stored file chosen in the
 * dialog.
 */
export type PublishSource =
  | { readonly kind: 'session'; readonly session: string; readonly path: string }
  | { readonly kind: 'stored'; readonly stored: string }
  | { readonly kind: 'choose' };

/** A read the opener makes and hands in; a TanStack query result satisfies it. */
export interface PublishRead<T> extends ListReadFlags {
  readonly data: T | undefined;
}

export interface PublishDialogProps {
  readonly title: string;
  readonly source: PublishSource;
  /** The publication published into, where the opener fixes it. */
  readonly publication?: string;
  /** `publishingQuery`'s read. */
  readonly publishing: PublishRead<PublishingFacts>;
  /** `publicationsQuery`'s read. */
  readonly publications: PublishRead<PublicationListing>;
  /** `myLimitsQuery`'s read. */
  readonly limits: PublishRead<MeLimits>;
  /** The hook that makes `publicationQuery`'s read; called only for an app that exists. */
  readonly usePublication: (name: string) => PublishRead<Publication>;
  readonly publish: (
    name: string,
    body: VersionPublish | VersionUploadBody,
  ) => Promise<PublishedVersion>;
  readonly goLive: (name: string, version: number) => Promise<unknown>;
  /**
   * Reads again what a write of the publication `name` changes; run after every publish and
   * go-live, one that answered an error included.
   */
  readonly onLanded: (name: string) => Promise<unknown>;
  /**
   * Told every refused publish and go-live. The dialog shows a refusal while it is open; the
   * host's own seat for one is needed once it is gone.
   */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}
