/** What a publish dialog's fields hold, and the publish they make. */
import type { PublicationEntry, VersionPublish, VersionUploadBody } from '@tai42/api-client';

import type { ContentKind } from '../publication-words';
import type { PublishSource } from './publish-dialog-props';

/** The choice of a publication that is not there yet; no name of one holds a colon. */
export const NEW_PUBLICATION = ':new';

export type ChosenSource = 'upload' | 'stored';

export interface PublishDraft {
  /** The chosen publication's name, or {@link NEW_PUBLICATION}. */
  readonly chosen: string;
  /** The new publication's name and kind. */
  readonly name: string;
  readonly kind: ContentKind;
  /** The source picked where the opener fixes none. */
  readonly from: ChosenSource;
  readonly files: VersionUploadBody['files'];
  readonly stored: string;
  readonly path: string;
  /** An app's fields; `undefined` while untouched, which publishes the live version's. */
  readonly start: string | undefined;
  readonly port: string | undefined;
  readonly notLive: boolean;
}

export function openingDraft(source: PublishSource, publication: string | undefined): PublishDraft {
  return {
    chosen: publication ?? NEW_PUBLICATION,
    name: '',
    kind: 'files',
    from: 'upload',
    files: [],
    stored: source.kind === 'stored' ? source.stored : '',
    path: source.kind === 'session' ? source.path : '',
    start: undefined,
    port: undefined,
    notLive: false,
  };
}

/** The publication a draft publishes into. */
export interface PublishTarget {
  readonly name: string;
  readonly kind: string;
  /** It is there: its kind is its own, and an app's live version has a command and a port. */
  readonly exists: boolean;
}

/** `undefined` where the chosen publication is not among `publications`. */
export function targetOf(
  draft: PublishDraft,
  publications: readonly PublicationEntry[],
): PublishTarget | undefined {
  if (draft.chosen === NEW_PUBLICATION) {
    return { name: draft.name.trim(), kind: draft.kind, exists: false };
  }
  const entry = publications.find(({ name }) => name === draft.chosen);
  return entry && { name: entry.name, kind: entry.kind, exists: true };
}

/** Whether content can come from `source`: an app's comes from a session alone. */
export function takesContent(source: PublishSource, kind: string): boolean {
  return kind !== 'app' || source.kind === 'session';
}

function contentOf(
  draft: PublishDraft,
  source: PublishSource,
): VersionPublish | VersionUploadBody | undefined {
  if (source.kind === 'session') {
    const path = draft.path.trim();
    return path === '' ? undefined : { session: source.session, path };
  }
  if (source.kind === 'choose' && draft.from === 'upload') {
    return draft.files.length === 0 ? undefined : { files: draft.files };
  }
  const stored = draft.stored.trim();
  return stored === '' ? undefined : { stored };
}

/** The publish the fields make; `undefined` while a name or the content is missing. */
export function publishBody(
  draft: PublishDraft,
  source: PublishSource,
  target: PublishTarget,
): VersionPublish | VersionUploadBody | undefined {
  if (target.name === '' || !takesContent(source, target.kind)) return undefined;
  const content = contentOf(draft, source);
  if (content === undefined) return undefined;
  return {
    ...content,
    ...(target.exists ? {} : { kind: target.kind }),
    ...(target.kind === 'app' && draft.start !== undefined ? { start: draft.start } : {}),
    ...(target.kind === 'app' && draft.port !== undefined ? { port: Number(draft.port) } : {}),
    ...(draft.notLive ? { live: false } : {}),
  };
}
