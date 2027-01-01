/**
 * The preset's input and output contract fields: the input schema, the input map, the
 * output schema and the output map. Each is optional; the pairing, compile and render
 * rules are the server's. The schema descriptions vary by dialog (a create states what
 * the field is; a new version also says how to carry or drop the current value), so the
 * caller supplies them, the input schema's from {@link INPUT_SCHEMA_DESCRIPTION}.
 */
import type { TemplatedText } from '@tai42/api-client';
import {
  BindingTemplatedJqField,
  SchemaEditor,
  type SchemaEditorDraft,
  type TemplatedTextCatalog,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** What the input schema is, in every dialog's words. */
export const INPUT_SCHEMA_DESCRIPTION =
  'An optional JSON Schema for what callers send. An input map needs one. ' +
  'Most tools take a schema only together with an input map. ' +
  'To mark an input as a file, give it "x-tai42-attachment": true, for example ' +
  '{"type": "object", "properties": {"document": {"type": "string", "x-tai42-attachment": true}}}.';

const INPUT_MAP_DESCRIPTION =
  "An optional jq program that turns the caller's input (.) into the base tool's arguments. " +
  '$fixed holds the fixed kwargs. $converted holds the converted files: ' +
  '{text: $converted[.document].text} gives the tool, as its argument text, ' +
  'the text of the file given as document.';

export interface PresetIoFieldsProps {
  readonly inputSchema: SchemaEditorDraft;
  readonly onInputSchemaChange: (change: SchemaEditorDraft) => void;
  readonly inputMap: TemplatedText | null;
  readonly onInputMapChange: (map: TemplatedText | null) => void;
  readonly outputSchema: SchemaEditorDraft;
  readonly onOutputSchemaChange: (change: SchemaEditorDraft) => void;
  readonly outputMap: TemplatedText | null;
  readonly onOutputMapChange: (map: TemplatedText | null) => void;
  readonly inputSchemaDescription: string;
  readonly outputSchemaDescription: string;
  /** The stored templates a map may reference. */
  readonly templates: TemplatedTextCatalog;
  /** Prefixes the two schema editors' ids (`<prefix>-input-schema`, `<prefix>-output-schema`). */
  readonly idPrefix: string;
}

export function PresetIoFields({
  inputSchema,
  onInputSchemaChange,
  inputMap,
  onInputMapChange,
  outputSchema,
  onOutputSchemaChange,
  outputMap,
  onOutputMapChange,
  inputSchemaDescription,
  outputSchemaDescription,
  templates,
  idPrefix,
}: PresetIoFieldsProps): ReactNode {
  return (
    <>
      <SchemaEditor
        value={inputSchema.schema}
        onChange={onInputSchemaChange}
        requireTitle={false}
        label="Input schema"
        description={inputSchemaDescription}
        idPrefix={`${idPrefix}-input-schema`}
      />

      <BindingTemplatedJqField
        label="Input map"
        value={inputMap}
        onChange={onInputMapChange}
        description={INPUT_MAP_DESCRIPTION}
        templates={templates}
      />

      <SchemaEditor
        value={outputSchema.schema}
        onChange={onOutputSchemaChange}
        requireTitle={false}
        label="Output schema"
        description={outputSchemaDescription}
        idPrefix={`${idPrefix}-output-schema`}
      />

      <BindingTemplatedJqField
        label="Output map"
        value={outputMap}
        onChange={onOutputMapChange}
        description="An optional jq program that reshapes the base tool's result (.) before the output schema is checked."
        templates={templates}
      />
    </>
  );
}
