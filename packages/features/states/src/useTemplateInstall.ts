/**
 * Installing an uploaded state template from an upload door: a first upload never overwrites —
 * a name clash holds the upload as `pendingReplace` for the Replace confirm, and only
 * `replaceTemplate` retries with replace=true and the jq choice the confirm made.
 * `onInstalled` runs after every install that lands.
 */
import { useApi, useRouteUnauthorized } from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import type { UploadSelection } from './readUploadSelection';
import {
  type PendingTemplateReplace,
  type StateTemplateUpload,
  uploadStateTemplate,
} from './state-template-upload';

export interface TemplateInstall {
  readonly pendingReplace: PendingTemplateReplace | null;
  readonly setPendingReplace: (value: PendingTemplateReplace | null) => void;
  readonly installTemplate: (name: string, selection: UploadSelection) => Promise<void>;
  readonly replaceTemplate: (
    pending: PendingTemplateReplace,
    jq: string | null | undefined,
  ) => Promise<void>;
}

export function useTemplateInstall({
  onInstalled,
}: {
  onInstalled: () => Promise<unknown>;
}): TemplateInstall {
  const api = useApi();
  const routeUnauthorized = useRouteUnauthorized();
  const [pendingReplace, setPendingReplace] = useState<PendingTemplateReplace | null>(null);

  const uploadMutation = useMutation({
    mutationFn: ({
      name,
      upload,
      replace,
    }: {
      name: string;
      upload: StateTemplateUpload;
      replace: boolean;
    }) => uploadStateTemplate(api, routeUnauthorized, name, upload, replace),
  });

  const installTemplate = async (name: string, selection: UploadSelection): Promise<void> => {
    const { document, jq } = selection;
    const outcome = await uploadMutation.mutateAsync({
      name,
      upload: { document, jq: jq?.text },
      replace: false,
    });
    if (outcome.kind === 'name-clash') {
      setPendingReplace({ name, document, jq, storedJq: outcome.storedJq });
      return;
    }
    await onInstalled();
  };

  const replaceTemplate = async (
    pending: PendingTemplateReplace,
    jq: string | null | undefined,
  ): Promise<void> => {
    await uploadMutation.mutateAsync({
      name: pending.name,
      upload: { document: pending.document, jq },
      replace: true,
    });
    setPendingReplace(null);
    await onInstalled();
  };

  return { pendingReplace, setPendingReplace, installTemplate, replaceTemplate };
}
