/**
 * The create-preset draft: every value the create form edits, blank to start, with its
 * setter, and the validity flags its editors report. `draft` is the slice the create and
 * validate bodies are built from.
 */
import type { PresetExtensionElement, StateBinding, TemplatedText } from '@tai42/api-client';
import type { SchemaEditorDraft } from '@tai42/studio-sdk';
import { useState } from 'react';

import type { CreateDraft } from './usePresetMutations';

const NO_SCHEMA: SchemaEditorDraft = { schema: null, valid: true };

export function useCreatePresetDraft() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [base, setBase] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [combos, setCombos] = useState<PresetExtensionElement[][]>([]);
  const [inputSchema, setInputSchema] = useState<SchemaEditorDraft>(NO_SCHEMA);
  const [inputMap, setInputMap] = useState<TemplatedText | null>(null);
  const [outputSchema, setOutputSchema] = useState<SchemaEditorDraft>(NO_SCHEMA);
  const [outputMap, setOutputMap] = useState<TemplatedText | null>(null);
  // The optional door-layer state binding applied around every run of this preset.
  const [stateBinding, setStateBinding] = useState<StateBinding | null>(null);
  const [kwargsText, setKwargsText] = useState('{}');
  const [kwargsError, setKwargsError] = useState<string | undefined>(undefined);
  // Whether the fixed-kwargs editor's rows are all valid; a half-edited row blocks submit.
  const [kwargsRowsValid, setKwargsRowsValid] = useState(true);
  // Whether the extension combos carry only known names; an unknown name blocks submit.
  const [extensionsValid, setExtensionsValid] = useState(true);

  const draft: CreateDraft = {
    name,
    description,
    base,
    combos,
    kwargsText,
    inputSchema,
    inputMap,
    outputSchema,
    outputMap,
    stateBinding,
    extensionsValid,
    kwargsRowsValid,
  };
  return {
    draft,
    setName,
    setDescription,
    setBase,
    tags,
    setTags,
    setCombos,
    setInputSchema,
    setInputMap,
    setOutputSchema,
    setOutputMap,
    setStateBinding,
    setKwargsText,
    kwargsError,
    setKwargsError,
    setKwargsRowsValid,
    setExtensionsValid,
  };
}
