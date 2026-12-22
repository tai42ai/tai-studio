/**
 * Installing an uploaded state template from an upload door: a first upload never overwrites —
 * a name clash holds the upload as `pendingReplace` for the Replace confirm and answers the
 * refusal that confirm stands for, `null` where the template landed; only `replaceTemplate`
 * retries with replace=true and the jq choice the confirm made.
 * `installed` is the last landed install's answer until `clearInstalled`, which a door calls as
 * each upload attempt starts.
 */
import type { StateMigrationBody } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { stateTemplatesKey } from './keys';
import type { MigrationSaved } from './MigrationSavedLine';
import type { UploadSelection } from './readUploadSelection';
import {
  type PendingTemplateReplace,
  type StateTemplateUpload,
  uploadStateTemplate,
} from './state-template-upload';
import { useSchemaChangeRefresh } from './useSchemaChangeRefresh';

export interface TemplateInstall {
  readonly pendingReplace: PendingTemplateReplace | null;
  readonly setPendingReplace: (value: PendingTemplateReplace | null) => void;
  readonly installTemplate: (name: string, selection: UploadSelection) => Promise<Error | null>;
  readonly replaceTemplate: (
    pending: PendingTemplateReplace,
    jq: string | null | undefined,
    migration: StateMigrationBody | undefined,
  ) => Promise<void>;
  readonly installed: MigrationSaved | null;
  readonly clearInstalled: () => void;
}

export function useTemplateInstall(): TemplateInstall {
  const api = useApi();
  const queryClient = useQueryClient();
  const refresh = useSchemaChangeRefresh();
  const [pendingReplace, setPendingReplace] = useState<PendingTemplateReplace | null>(null);
  const [installed, setInstalled] = useState<MigrationSaved | null>(null);

  const uploadMutation = useMutation({
    mutationFn: ({
      name,
      upload,
      replace,
    }: {
      name: string;
      upload: StateTemplateUpload;
      replace: boolean;
    }) => uploadStateTemplate(api, name, upload, replace),
  });

  const installTemplate = async (
    name: string,
    selection: UploadSelection,
  ): Promise<Error | null> => {
    const { document, jq } = selection;
    const outcome = await uploadMutation.mutateAsync({
      name,
      upload: { document, jq: jq?.text },
      replace: false,
    });
    if (outcome.kind === 'name-clash') {
      setPendingReplace({ name, document, jq, storedJq: outcome.storedJq });
      return new Error(`A template named ${name} is already stored.`);
    }
    setInstalled(outcome.template);
    // No state attaches a template that was not there: only the catalog changes.
    await queryClient.invalidateQueries({ queryKey: stateTemplatesKey });
    return null;
  };

  const replaceTemplate = async (
    pending: PendingTemplateReplace,
    jq: string | null | undefined,
    migration: StateMigrationBody | undefined,
  ): Promise<void> => {
    const outcome = await uploadMutation.mutateAsync({
      name: pending.name,
      upload: { document: pending.document, jq, migration },
      replace: true,
    });
    setPendingReplace(null);
    if (outcome.kind === 'installed') setInstalled(outcome.template);
    // A replace changes the schema, and with a migration the records, of every attached state.
    await refresh();
  };

  const clearInstalled = (): void => {
    setInstalled(null);
  };

  return {
    pendingReplace,
    setPendingReplace,
    installTemplate,
    replaceTemplate,
    installed,
    clearInstalled,
  };
}
