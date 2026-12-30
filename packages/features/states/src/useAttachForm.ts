/**
 * What the attach form holds: the chosen template, its parameter and declaration values and the
 * place, the form's own check of them, and the attach body they make.
 */
import type { StateAttachBody, StateTemplateListItem } from '@tai42/api-client';
import {
  defaultValueForSchema,
  type JsonSchema,
  NoFiniteValueError,
  type SchemaFormErrors,
  validateAgainstSchema,
} from '@tai42/studio-sdk';
import { useMemo, useState } from 'react';

import { declarationsSchema, declaresAnything, paramsSchema } from './stateTemplateSchemas';

/** Where the form offers to place the template. */
export type Place = 'root' | 'own-name';

/** Every parameter that has a default is left to it. */
const NONE_OWN: ReadonlySet<string> = new Set();

/** A template's starting parameter and declaration values. */
interface AttachmentSeed {
  readonly params: unknown;
  readonly declarations: unknown;
}

/**
 * Seed a chosen template's parameter and declaration values, or the message saying
 * why it cannot be attached: a schema that admits no finite value has no value the
 * user could ever submit. Any other error propagates.
 */
function seedAttachment(
  name: string,
  template: StateTemplateListItem | undefined,
): AttachmentSeed | string {
  try {
    const declarations = declarationsSchema(template);
    return {
      params: defaultValueForSchema(paramsSchema(template, NONE_OWN)),
      declarations: declarations === null ? {} : defaultValueForSchema(declarations),
    };
  } catch (error) {
    if (!(error instanceof NoFiniteValueError)) throw error;
    console.error(`Template '${name}' cannot be attached`, error);
    return `Template '${name}' cannot be attached: ${error.message}`;
  }
}

/** Why the form does not admit `value`, by field path; a schema with no field admits any. */
function errorsOf(schema: JsonSchema | null, value: unknown): SchemaFormErrors {
  return declaresAnything(schema) ? validateAgainstSchema(schema, value) : {};
}

export interface AttachForm {
  /** The chosen template's name; `''` while none is chosen. */
  readonly template: string;
  readonly selected: StateTemplateListItem | undefined;
  /** Why the last choice was refused. */
  readonly templateError: string | undefined;
  readonly choose: (name: string) => void;
  /** The schema of the parameters drawn as fields. */
  readonly paramSchema: JsonSchema;
  /** The value of every parameter drawn as a field. */
  readonly parameters: Readonly<Record<string, unknown>>;
  readonly paramErrors: SchemaFormErrors;
  readonly setParams: (next: unknown) => void;
  readonly setUseDefault: (name: string, useDefault: boolean) => void;
  readonly declSchema: JsonSchema | null;
  readonly declarations: unknown;
  readonly declErrors: SchemaFormErrors;
  readonly setDeclarations: (next: unknown) => void;
  readonly place: Place;
  readonly setPlace: (next: Place) => void;
  readonly body: StateAttachBody;
  /** Whether a template is chosen and no value is flagged. */
  readonly valid: boolean;
}

export function useAttachForm(templates: readonly StateTemplateListItem[]): AttachForm {
  const [template, setTemplate] = useState('');
  const [templateError, setTemplateError] = useState<string | undefined>(undefined);
  const [place, setPlace] = useState<Place>('root');
  // The parameters with a default that are given a value of their own.
  const [own, setOwn] = useState(NONE_OWN);
  const [params, setParams] = useState<unknown>({});
  const [declarations, setDeclarations] = useState<unknown>({});

  const selected = templates.find((t) => t.name === template);
  const paramSchema = useMemo(() => paramsSchema(selected, own), [selected, own]);
  const declSchema = declarationsSchema(selected);
  // A parameter left to its default is not sent, whatever its field held.
  const parameters = Object.fromEntries(
    Object.entries((params ?? {}) as Record<string, unknown>).filter(
      ([name]) => paramSchema.properties?.[name] !== undefined,
    ),
  );
  const paramErrors = errorsOf(paramSchema, parameters);
  const declErrors = errorsOf(declSchema, declarations);

  const choose = (name: string): void => {
    // A template that cannot be seeded is refused: the choice stays as it was
    // and the field says why.
    const seed = seedAttachment(
      name,
      templates.find((t) => t.name === name),
    );
    if (typeof seed === 'string') {
      setTemplateError(seed);
      return;
    }
    setTemplateError(undefined);
    setTemplate(name);
    setPlace('own-name');
    setOwn(NONE_OWN);
    setParams(seed.params);
    setDeclarations(seed.declarations);
  };

  const setUseDefault = (name: string, useDefault: boolean): void => {
    const next = new Set(own);
    if (useDefault) {
      next.delete(name);
    } else {
      next.add(name);
      const opened = paramsSchema(selected, next);
      const value = defaultValueForSchema(opened.properties?.[name] ?? {}, opened);
      setParams({ ...parameters, [name]: value });
    }
    setOwn(next);
  };

  return {
    template,
    selected,
    templateError,
    choose,
    paramSchema,
    parameters,
    paramErrors,
    setParams,
    setUseDefault,
    declSchema,
    declarations,
    declErrors,
    setDeclarations,
    place,
    setPlace,
    body: {
      path: place === 'root' ? [] : [template],
      parameters,
      declarations: (declarations ?? {}) as Record<string, unknown>,
    },
    valid:
      template !== '' &&
      Object.keys(paramErrors).length === 0 &&
      Object.keys(declErrors).length === 0,
  };
}
