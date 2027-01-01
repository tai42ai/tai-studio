/**
 * The dialog that adds a conversion to the list for everyone or to the reader's own: the tool,
 * the two formats, and the tool's argument that gets the file where the tool has several.
 */
import {
  type MediaConversion,
  type MediaConversionDeclare,
  type MediaFormat,
  refusedFieldFromError,
} from '@tai42/api-client';
import {
  Field,
  FormDialog,
  placeRefusal,
  refusalUnder,
  Select,
  ToolPicker,
  toolsListKey,
  useApi,
  useToolDisplayNames,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { declarationOf, NEW_CONVERSION, withFrom, withTo, withTool } from './conversion-draft';
import { type ConversionList, pairLabel } from './conversion-pairs';
import { asksFileArgument, FileInputField } from './FileInputField';
import { formatGroups } from './formats';
import { PairDefaultNote } from './PairDefaultNote';
import { readAgainAfterConversionWrite } from './reads';
import { useFileInput } from './useFileInput';

const SCOPE = 'add conversion';
const TITLES: Readonly<Record<ConversionList, string>> = {
  everyone: 'Add conversion for everyone',
  own: 'Add your own conversion',
};

export interface AddConversionDialogProps {
  /** The list the conversion is added to. */
  readonly list: ConversionList;
  readonly formats: readonly MediaFormat[];
  /** The conversions of both lists. */
  readonly conversions: readonly MediaConversion[];
  /** Says the save in the page's live region. */
  readonly announce: (message: string) => void;
  /** Told once the write landed and the conversions are read again. */
  readonly onAdded: (added: MediaConversion) => void;
  /** Told each refusal, for the page's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function AddConversionDialog({
  list,
  formats,
  conversions,
  announce,
  onAdded,
  onFailed,
  onClose,
}: AddConversionDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const displayNames = useToolDisplayNames();
  const [draft, setDraft] = useState(NEW_CONVERSION);
  const tools = useQuery({
    queryKey: toolsListKey,
    queryFn: ({ signal }) => api.listTools(signal),
  });
  const { input, read: schemaRead } = useFileInput(draft.tool);
  const add = useMutation({
    mutationFn: (body: MediaConversionDeclare) =>
      list === 'everyone' ? api.declareMediaConversion(body) : api.declareMyMediaConversion(body),
    onError: (error, body) => {
      const about = `add ${body.tool} for ${pairLabel(formats, body)}`;
      onFailed({ error, scope: SCOPE, about });
    },
  });

  const declaration = declarationOf(draft, input);
  const members = [
    'tool',
    'from_format',
    'to_format',
    ...(asksFileArgument(input) ? ['file_argument'] : []),
  ];
  const placed = (error: unknown) => placeRefusal(error, refusedFieldFromError(error), members);
  const refusal = placed(add.error);

  const submit = async (): Promise<void> => {
    if (declaration === null) return;
    const added = await add.mutateAsync(declaration);
    await readAgainAfterConversionWrite(queryClient);
    const said = `Added: ${added.tool} converts ${pairLabel(formats, added)}`;
    announce(declaration.make_default ? `${said}. It is now the default.` : said);
    onAdded(added);
  };

  const offered = formats.map(({ format }) => format);
  return (
    <FormDialog
      title={TITLES[list]}
      description="The tool gets a link to the file and gives the file back in the new format."
      refreshNoun="this form"
      refreshReads={[schemaRead]}
      submitLabel="Add"
      pendingLabel="Adding"
      submitDisabled={declaration === null}
      errorScope={SCOPE}
      failureShownInBody={(error) => (placed(error)?.member ?? null) !== null}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="tai-stack">
        <ToolPicker
          query={tools}
          value={draft.tool}
          onChange={(tool) => {
            setDraft((held) => withTool(held, tool));
          }}
          label="Tool"
          displayNames={displayNames}
          emptyNote="No tools are registered on this deployment."
          error={input.kind === 'unknown-tool' ? input.message : refusalUnder(refusal, 'tool')}
        />
        <Field label="From" error={refusalUnder(refusal, 'from_format')}>
          <Select
            value={draft.from ?? ''}
            groups={formatGroups(formats, offered, 'from')}
            onValueChange={(from) => {
              setDraft((held) => withFrom(held, from));
            }}
          />
        </Field>
        <Field label="To" error={refusalUnder(refusal, 'to_format')}>
          <Select
            value={draft.to ?? ''}
            groups={formatGroups(
              formats,
              offered.filter((format) => format !== draft.from),
              'to',
            )}
            onValueChange={(to) => {
              setDraft((held) => withTo(held, to));
            }}
          />
        </Field>
        <FileInputField
          input={input}
          value={draft.fileArgument}
          onChange={(fileArgument) => {
            setDraft((held) => ({ ...held, fileArgument }));
          }}
          error={refusalUnder(refusal, 'file_argument')}
        />
        <PairDefaultNote
          list={list}
          formats={formats}
          conversions={conversions}
          draft={draft}
          onMakeDefault={(makeDefault) => {
            setDraft((held) => ({ ...held, makeDefault }));
          }}
        />
      </div>
    </FormDialog>
  );
}
