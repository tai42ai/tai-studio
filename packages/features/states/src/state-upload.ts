/**
 * The states upload door: reads a `.json` state or state-template document (a state template
 * optionally with its `.jq` file) and PUTs it by its `kind`. A state template installs through
 * {@link useTemplateInstall}, so a name clash waits on the Replace confirm; a state's 409 is a
 * genuine conflict (a narrowing over records, or a stranding kind removal) with no replace
 * flag, so it surfaces loudly. Every upload failure is a loud inline message, never swallowed.
 */
import type { StateDeclarationBody } from '@tai42/api-client';
import { useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';

import type { UploadSelection } from './readUploadSelection';
import { useSchemaChangeRefresh } from './useSchemaChangeRefresh';
import { type TemplateInstall, useTemplateInstall } from './useTemplateInstall';
import { type UploadInput, useUploadInput } from './useUploadInput';

export type StateUpload = UploadInput & TemplateInstall;

/** Resolve which document a parsed upload declares (or throw a loud message). */
function documentKind(body: Record<string, unknown>): {
  name: string;
  kind: 'state' | 'state-template';
} {
  const name = typeof body.name === 'string' ? body.name : '';
  if (name === '') throw new Error('This file has no `name`.');
  if (body.kind === 'state-template') return { name, kind: 'state-template' };
  if (body.kind === 'state') return { name, kind: 'state' };
  throw new Error('This file has no `kind` — expected state or state-template.');
}

export function useStateUpload(writeEnds: WriteLineEnds): StateUpload {
  const api = useApi();
  const refresh = useSchemaChangeRefresh();
  const install = useTemplateInstall();

  const putMutation = useMutation({
    mutationFn: (body: StateDeclarationBody) => api.putState(body.name, body),
  });

  const putState = async (name: string, { document: body, jq }: UploadSelection) => {
    if (jq !== undefined) {
      throw new Error('A .jq file goes with a state-template document, not a state.');
    }
    // The server reads `true` as one day.
    if (typeof body.retention_days === 'boolean') {
      throw new Error(
        `\`retention_days\` must be a number of days or null, not ${String(body.retention_days)}.`,
      );
    }
    // Each field goes as the file has it: the server refuses a wrong type, naming the field.
    const {
      description = '',
      schema = {},
      subject_kinds = [],
      default_subject_kind = '',
      retention_days = null,
    } = body as Partial<StateDeclarationBody>;
    // The declaration PUT is an upsert (no replace flag); a file carries no migration,
    // so a narrowing over records is refused with a 409.
    await putMutation.mutateAsync({
      name,
      description,
      schema,
      subject_kinds,
      default_subject_kind,
      retention_days,
    });
    await refresh(name);
  };

  const input = useUploadInput({
    writeEnds,
    onAttempt: install.clearInstalled,
    handle: async (selection) => {
      const { name, kind } = documentKind(selection.document);
      if (kind === 'state-template') return install.installTemplate(name, selection);
      await putState(name, selection);
      return null;
    },
  });

  return { ...input, ...install };
}
