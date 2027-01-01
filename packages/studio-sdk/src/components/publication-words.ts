/** The words of a publication every screen shares: its kinds, its name's help and its state. */
import type { PageKind, PublicationAppState, PublicationEntry } from '@tai42/api-client';

import { formatBytes } from '../format';

/** The kinds a publish brings content to; every other kind is a page kind. */
export type ContentKind = 'files' | 'app';

const CONTENT_KIND_LABELS: Readonly<Record<ContentKind, string>> = { files: 'Files', app: 'App' };

export const CONTENT_KIND_HELP =
  'Files serves the folder or file as it is. An app runs a command in the folder and answers on a port.';

export function isContentKind(kind: string): kind is ContentKind {
  return Object.hasOwn(CONTENT_KIND_LABELS, kind);
}

/** A kind as a choice: its name and its label. */
export interface PublicationKindChoice {
  readonly value: string;
  readonly label: string;
}

/** Files and App, then each page kind the deployment has. */
export function publicationKindChoices(pageKinds: readonly PageKind[]): PublicationKindChoice[] {
  return [
    { value: 'files', label: CONTENT_KIND_LABELS.files },
    { value: 'app', label: CONTENT_KIND_LABELS.app },
    ...pageKinds.map(({ name, label }) => ({ value: name, label })),
  ];
}

/** A kind's label; a page kind the deployment has no more reads as its name. */
export function publicationKindLabel(kind: string, pageKinds: readonly PageKind[]): string {
  if (isContentKind(kind)) return CONTENT_KIND_LABELS[kind];
  return pageKinds.find(({ name }) => name === kind)?.label ?? kind;
}

/** The help of a publication's name, `domain` the publish domain in force. */
export function publicationNameHelp(domain: string): string {
  return `Lower-case letters, digits and hyphens, at most 53. The address becomes <name>.${domain}.`;
}

/** What a version holds: "2 files, 1.5 KB". */
export function publishedFilesLabel({
  count,
  bytes,
}: NonNullable<PublicationEntry['files']>): string {
  return `${String(count)} ${count === 1 ? 'file' : 'files'}, ${formatBytes(bytes)}`;
}

const APP_STATE_LABELS: Readonly<Record<PublicationAppState, string>> = {
  'nothing published': 'Nothing published',
  asleep: 'Asleep',
  starting: 'Starting',
  up: 'Up',
  failed: 'Failed',
};

/** What a publication's row says of its state: an app's live lane, else whether it serves. */
export function publicationStateLabel({
  enabled,
  kind,
  files,
  app_state: appState,
}: Pick<PublicationEntry, 'enabled' | 'kind' | 'files' | 'app_state'>): string {
  if (!enabled) return 'Disabled';
  if (appState !== null) return APP_STATE_LABELS[appState];
  return kind === 'files' && files === null ? 'Nothing published' : 'Serving';
}
