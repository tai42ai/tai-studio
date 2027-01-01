/** The line under the Publishing screen's title. */
import { isFeatureDisabled, publishingQuery, useApi } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

/** The form of every publication's address, once its domain is read; nothing while publishing is off. */
export function usePublishingDescription(): string | undefined {
  const api = useApi();
  const { data, error } = useQuery(publishingQuery(api));
  if (data === undefined || isFeatureDisabled(error)) return undefined;
  return `Every publication stands at <name>.${data.domain}.`;
}
