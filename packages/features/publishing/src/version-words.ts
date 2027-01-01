/** What the versions table says of a version: where it came from, how an app starts, and its files. */
import type { PublicationVersionBody } from '@tai42/api-client';
import { EMPTY_PLACEHOLDER, publishedFilesLabel } from '@tai42/studio-sdk';

/** Where a version's content came from. */
export function sourceWords({ source }: Pick<PublicationVersionBody, 'source'>): string {
  switch (source?.kind) {
    case 'session':
      return `Published from ${source.agent} v${String(source.agent_version)}`;
    case 'stored':
      return `Published from Storage: ${source.stored}`;
    case 'upload':
      return 'Uploaded';
    case undefined:
      return 'Created';
  }
}

/** An app version's start command and port. */
export function startWords({
  start,
  port,
}: Pick<PublicationVersionBody, 'start' | 'port'>): string {
  if (start === null || port === null) return EMPTY_PLACEHOLDER;
  return `${start}, port ${String(port)}`;
}

/** How many files a version holds, and their size. */
export function filesWords({ files }: Pick<PublicationVersionBody, 'files'>): string {
  return files === null ? EMPTY_PLACEHOLDER : publishedFilesLabel(files);
}
