/**
 * The state-template catalog's upload door: reads a `.json` template document and its optional
 * `.jq` file and installs them through {@link useTemplateInstall} (a name clash waits on the
 * Replace confirm). Every failure is a loud inline message.
 */
import { useQueryClient } from '@tanstack/react-query';

import { stateTemplatesKey } from './keys';
import { type TemplateInstall, useTemplateInstall } from './useTemplateInstall';
import { type UploadInput, useUploadInput } from './useUploadInput';

export type TemplateUpload = UploadInput & TemplateInstall;

export function useTemplateUpload(): TemplateUpload {
  const queryClient = useQueryClient();
  const install = useTemplateInstall({
    onInstalled: () => queryClient.invalidateQueries({ queryKey: stateTemplatesKey }),
  });
  const input = useUploadInput(async (selection) => {
    const name = typeof selection.document.name === 'string' ? selection.document.name : '';
    if (name === '') throw new Error('This template document has no `name`.');
    await install.installTemplate(name, selection);
  });
  return { ...input, ...install };
}
