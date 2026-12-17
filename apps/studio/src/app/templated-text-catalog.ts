/**
 * The stored-template catalog the shell hands every `SchemaForm` through
 * `TemplatedTextCatalogContext`: a schema-built templated-text field offers these
 * template ids in its stored-template picker. The SDK's templated-text reads gate the
 * list on a storage backend being present (the list door refuses without one) and key
 * both reads as the feature forms do, so a page that already reads them serves each
 * once.
 */
import {
  type TemplatedTextCatalog,
  templatedTextCatalog,
  templatedTextReads,
  useApi,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';

export function useShellTemplatedTextCatalog(): TemplatedTextCatalog {
  const reads = templatedTextReads(useApi());
  const storage = useQuery(reads.storage);
  const templates = useQuery(reads.templateNames(storage.data));
  return templatedTextCatalog(storage, templates);
}
