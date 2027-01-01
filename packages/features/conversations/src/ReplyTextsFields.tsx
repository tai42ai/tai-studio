/**
 * The route form's "Reply texts" group. A door admits some sixty replies and a route words a few,
 * so the group draws the replies the route words, the platform's apart from the channel's, and
 * each part's picker finds one more by its description, its code or its built-in text.
 */
import type { ConversationReplyCodes, ReplyTextDeclaration, ReplyTexts } from '@tai42/api-client';
import {
  Field,
  type FieldWords,
  type RecordEntryContext,
  RecordEntryRendererContext,
  SchemaForm,
  type SchemaFormErrors,
  SearchableSelect,
  Textarea,
} from '@tai42/studio-sdk';
import { type ReactNode, useMemo } from 'react';

import { failedByKind, ReadFailure, useRegisterConversationRead } from './read-states';
import {
  builtInText,
  countsSomething,
  groupErrors,
  type HeldCodes,
  pluralFormsOf,
  REPLY_TEXT,
  replyTextsSchema,
  splitHeldCodes,
} from './route-reply-texts';
import type { RouteFormValue } from './route-schema';
import { useReplyCodes } from './use-reply-codes';

const DESCRIPTION =
  "Your own words for what a person reads when neither the agent nor the target wrote it. Texts per language, keyed by BCP 47 tag: a person reads the text of their language, else the route's language, else the built-in English. A reply not shown here reads its built-in text.";

const NOT_ADMITTED =
  'The picked door has no such reply, so the route cannot be saved with these texts. Remove them, or pick their door again.';

/** The width a text keeps: with less left in its row, it takes a line of its own. */
const TEXT_WIDTH = '9rem';

/** A reply's map is keyed by language, and says so. */
const LANGUAGE_WORDS: FieldWords = { keyLabel: 'Language', addEntry: 'Add a language' };

const NO_DECLARATIONS: ReadonlyMap<string, ReplyTextDeclaration> = new Map();

function TextBox({
  label,
  description,
  error,
  value,
  placeholder,
  onChange,
}: {
  readonly label: string;
  readonly description?: string;
  readonly error: string | undefined;
  readonly value: string;
  readonly placeholder: string | undefined;
  readonly onChange: (text: string) => void;
}): ReactNode {
  return (
    <Field label={label} description={description} error={error}>
      <Textarea
        rows={2}
        maxLength={REPLY_TEXT.maxLength}
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}

/** The forms a counting text is edited as; a plain text is its `other` form. */
function formsOf(value: unknown): Readonly<Record<string, string>> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, string>)
    : { other: typeof value === 'string' ? value : '' };
}

/** One language's text of one reply: a text box, or one per plural form of the language. */
function ReplyTextEntry({
  entry: { keyName, duplicateKey, path, value, onChange },
  declaration,
  counts,
  errors,
}: {
  readonly entry: RecordEntryContext;
  readonly declaration: ReplyTextDeclaration | undefined;
  readonly counts: boolean;
  readonly errors: SchemaFormErrors;
}): ReactNode {
  const errorAt = (at: string): string | undefined => (duplicateKey ? undefined : errors[at]);
  const placeholder = (form?: string): string | undefined =>
    declaration === undefined ? undefined : builtInText(declaration, form);
  if (!counts) {
    return (
      <div style={{ minWidth: TEXT_WIDTH }}>
        <TextBox
          label="Text"
          error={errorAt(path)}
          value={typeof value === 'string' ? value : ''}
          placeholder={placeholder()}
          onChange={onChange}
        />
      </div>
    );
  }
  const forms = formsOf(value);
  const offered = pluralFormsOf(keyName);
  const drawn = [...offered, ...Object.keys(forms).filter((form) => !offered.includes(form))];
  const setForm = (form: string, text: string): void => {
    const { [form]: _replaced, ...rest } = forms;
    // `other` stays while blank, so its error can say it is needed.
    onChange(text === '' && form !== 'other' ? rest : { ...rest, [form]: text });
  };
  return (
    <div className="tai-stack" style={{ minWidth: TEXT_WIDTH }}>
      {drawn.map((form) => (
        <TextBox
          key={form}
          label={`${form.charAt(0).toUpperCase()}${form.slice(1)}`}
          description={form === 'other' ? 'For every number without a form of its own.' : undefined}
          error={errorAt(`${path}.${form}`) ?? (form === 'other' ? errorAt(path) : undefined)}
          value={forms[form] ?? ''}
          placeholder={placeholder(form)}
          onChange={(text) => {
            setForm(form, text);
          }}
        />
      ))}
    </div>
  );
}

interface TextsProps {
  readonly value: ReplyTexts;
  readonly onChange: (next: ReplyTexts) => void;
  readonly errors: SchemaFormErrors;
}

/** The replies of `codes`, each with its texts by language. */
function WordedReplies({
  codes,
  declared,
  idPrefix,
  value,
  onChange,
  errors,
}: TextsProps & {
  readonly codes: readonly string[];
  readonly declared: ReadonlyMap<string, ReplyTextDeclaration>;
  readonly idPrefix: string;
}): ReactNode {
  const listed = codes.join(' ');
  const schema = useMemo(
    () => replyTextsSchema(listed === '' ? [] : listed.split(' '), declared),
    [listed, declared],
  );
  if (codes.length === 0) return null;
  return (
    <RecordEntryRendererContext.Provider
      value={(entry) => {
        const declaration = declared.get(entry.mapPath);
        return (
          <ReplyTextEntry
            entry={entry}
            declaration={declaration}
            counts={countsSomething(declaration, value[entry.mapPath] ?? {})}
            errors={errors}
          />
        );
      }}
    >
      <SchemaForm
        schema={schema}
        value={value}
        onChange={(next) => {
          onChange(next as ReplyTexts);
        }}
        errors={errors}
        idPrefix={idPrefix}
        fieldWording={Object.fromEntries(codes.map((code) => [code, LANGUAGE_WORDS]))}
      />
    </RecordEntryRendererContext.Provider>
  );
}

/** The replies one owner declares: the worded ones, then the picker that adds another. */
function DeclaredReplies({
  owner,
  declarations,
  codes,
  ...texts
}: TextsProps & {
  /** Who declares them: `platform`, or the channel's name. */
  readonly owner: string;
  readonly declarations: readonly ReplyTextDeclaration[];
  readonly codes: readonly string[];
}): ReactNode {
  const { value, onChange } = texts;
  const declared = useMemo(
    () => new Map(declarations.map((declaration) => [declaration.code, declaration])),
    [declarations],
  );
  return (
    <ReplyGroup label={`${owner.charAt(0).toUpperCase()}${owner.slice(1)} replies`}>
      <WordedReplies codes={codes} declared={declared} idPrefix={`reply-${owner}`} {...texts} />
      <Field label={`Add a ${owner} reply`}>
        <SearchableSelect
          value=""
          placeholder="Search or choose a reply"
          searchLabel={`Search ${owner} replies`}
          options={declarations
            .filter(({ code }) => !codes.includes(code))
            .map((declaration) => ({
              value: declaration.code,
              label: declaration.description,
              description: `${declaration.code}: ${builtInText(declaration)}`,
            }))}
          onValueChange={(code) => {
            onChange({ ...value, [code]: {} });
          }}
        />
      </Field>
    </ReplyGroup>
  );
}

/** One owner's replies in a card of its own, under the owner's line. */
function ReplyGroup({
  label,
  error,
  children,
}: {
  readonly label: string;
  readonly error?: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <Field group label={label} error={error}>
      <div className="tai-card tai-stack">{children}</div>
    </Field>
  );
}

function LoadingLine({ text }: { readonly text: string }): ReactNode {
  return (
    <p role="status" className="tai-muted" style={{ margin: 0 }}>
      {text}
    </p>
  );
}

/** The replies the picked door admits; the channel's wait while its door's answer is `changing`. */
function AdmittedReplies({
  codes,
  held,
  channel,
  changing,
  ...texts
}: TextsProps & {
  readonly codes: ConversationReplyCodes;
  readonly held: HeldCodes;
  readonly channel: string;
  readonly changing: boolean;
}): ReactNode {
  return (
    <>
      <DeclaredReplies
        owner="platform"
        declarations={codes.platform}
        codes={held.platform}
        {...texts}
      />
      {changing ? <LoadingLine text="Loading the replies of the picked door…" /> : null}
      {changing || codes.channel.length === 0 ? null : (
        <DeclaredReplies
          owner={channel}
          declarations={codes.channel}
          codes={held.channel}
          {...texts}
        />
      )}
    </>
  );
}

/** The worded replies no list declares: refused by the door, or, with no list read, just kept. */
function OtherReplies({
  codes,
  listed,
  ...texts
}: TextsProps & { readonly codes: readonly string[]; readonly listed: boolean }): ReactNode {
  if (codes.length === 0) return null;
  return (
    <ReplyGroup
      label={listed ? 'Not on this door' : "The route's texts"}
      error={listed ? NOT_ADMITTED : undefined}
    >
      <WordedReplies codes={codes} declared={NO_DECLARATIONS} idPrefix="reply-other" {...texts} />
    </ReplyGroup>
  );
}

export function ReplyTextsFields({
  value: form,
  onChange,
  errors: formErrors,
}: {
  readonly value: RouteFormValue;
  readonly onChange: (next: RouteFormValue) => void;
  readonly errors: SchemaFormErrors | undefined;
}): ReactNode {
  const { delivery = {}, reply_texts: value = {} } = form;
  const codes = useReplyCodes(delivery);
  useRegisterConversationRead(codes);
  const texts: TextsProps = {
    value,
    onChange: (next) => {
      onChange({ ...form, reply_texts: next });
    },
    errors: groupErrors(formErrors),
  };
  const failed = codes.isLoadingError || failedByKind(codes);
  const known = failed ? undefined : codes.data;
  const held = splitHeldCodes(value, known);
  return (
    <Field group label="Reply texts" description={DESCRIPTION}>
      {codes.isPending ? <LoadingLine text="Loading the replies…" /> : null}
      {failed ? (
        <ReadFailure
          error={codes.error}
          onRetry={() => void codes.refetch()}
          forbiddenDescription="This session may not read the list of replies. The route keeps the texts it has."
          notFoundDescription="The server has no list of replies. The route keeps the texts it has."
        />
      ) : null}
      {known === undefined ? null : (
        <AdmittedReplies
          codes={known}
          held={held}
          channel={delivery.channel ?? ''}
          changing={codes.isPlaceholderData}
          {...texts}
        />
      )}
      {codes.isPending || codes.isPlaceholderData ? null : (
        <OtherReplies codes={held.other} listed={!failed} {...texts} />
      )}
    </Field>
  );
}
