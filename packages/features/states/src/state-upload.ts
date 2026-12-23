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
    // The declaration PUT is an upsert (no replace flag); a file carries no migration,
    // so a narrowing over records is refused with a 409.
    await putMutation.mutateAsync({
      name,
      description: typeof body.description === 'string' ? body.description : '',
      schema: (body.schema as Record<string, unknown> | undefined) ?? {},
      subject_kinds: Array.isArray(body.subject_kinds) ? (body.subject_kinds as string[]) : [],
      default_subject_kind:
        typeof body.default_subject_kind === 'string' ? body.default_subject_kind : '',
      retention_days: typeof body.retention_days === 'number' ? body.retention_days : null,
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
