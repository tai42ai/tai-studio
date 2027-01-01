/** The apps in the caller's reach: the publications of the kind `app`, one read for the whole tab. */
import type { PublicationEntry, PublicationListing } from '@tai42/api-client';
import { isFeatureDisabled, publicationsQuery, useApi } from '@tai42/studio-sdk';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

const appsOf = ({ items }: PublicationListing): readonly PublicationEntry[] =>
  items.filter(({ kind }) => kind === 'app');

export interface AppsRead {
  readonly list: UseQueryResult<readonly PublicationEntry[]>;
  /** The server answers that publishing is off, whatever an earlier read held. */
  readonly off: boolean;
}

export function useApps(): AppsRead {
  const api = useApi();
  const list = useQuery({ ...publicationsQuery(api), select: appsOf });
  return { list, off: isFeatureDisabled(list.error) };
}
