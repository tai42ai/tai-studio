/**
 * The union field renderer: a variant picker plus the active variant's fields.
 * An object variant renders its properties inline (skipping a discriminator tag
 * the variant fixes to one value, which the picker sets), with the variant's required fields carrying the
 * design system's required marker; a scalar/enum variant renders as a single
 * nested `node`. Selecting a variant
 * seeds a concrete value for it, preserving the fields the outgoing value shares with the new variant (see
 * {@link switchVariantValue}).
 *
 * One that may be left unset offers "Not set" first in the picker, which shows no variant.
 *
 * The variant picked or edited stays shown until another owner sets the value: the
 * value alone may not tell it, as while it is cleared or holds no tag yet. The variant shown
 * is kept with the value, so what checks the value reads it by the fields on the screen.
 */
import { type ReactNode, useLayoutEffect, useState } from 'react';

import { Field } from '../components/field';
import { Select } from '../components/select';
import { isRecord, ownValue } from '../guards';
import { classifySchema } from './classify';
import { skeletonValueForSchema } from './default-value';
import { FieldGroup } from './field-group';
import type { FieldModel, UnionVariant } from './field-model';
import type { FieldNodeComponent } from './field-node';
import { useNewestValue } from './newest-value';
import { NOT_SET_OPTION, unsetKey } from './not-set';
import { ObjectFields } from './object-fields';
import { allowedValues, fixedValue, isAllowed, propertyValues, resolveRef } from './resolve';
import { useSeedingAction } from './seeding-action';
import { groupClass } from './styles';
import type { JsonSchema, SchemaFormErrors } from './types';
import { keepDrawnVariant, shownVariantIndex } from './union';

/**
 * A concrete seed for a chosen union variant. Object variants get their full
 * skeleton (every required field minted, so the seed validates against the
 * variant's own schema); a scalar/enum variant that has no explicit default
 * still needs a non-`undefined` value so the selection sticks (otherwise
 * `shownVariantIndex` reads it back as "no variant" and the picker snaps empty).
 */
function seedVariantValue(schema: JsonSchema, root: JsonSchema): unknown {
  const seeded = skeletonValueForSchema(schema, root);
  if (seeded !== undefined) return seeded;
  return allowedValues(schema, root)?.[0];
}

/**
 * The value committed when the user switches to `target`. Typed values SURVIVE
 * the switch: the target's skeleton is minted first, then every top-level field
 * of the current value whose NAME exists in the target variant's properties is
 * carried over wholesale — the merge happens at the top level only, each carried
 * field keeping its nested contents as-is — so fields both variants share are
 * never silently discarded. A field absent from the current value keeps its freshly minted
 * seed. So does the tag, and a field whose held value the target does not allow (carried
 * over, the old variant's tag would re-select the old variant), unless the target fixes
 * the field to one value: then it takes that value. A target that is no object has no
 * fields to carry, so it is seeded wholesale.
 */
function switchVariantValue(
  current: unknown,
  target: UnionVariant,
  discriminator: string | undefined,
  root: JsonSchema,
): unknown {
  const seeded = seedVariantValue(target.schema, root);
  const { model } = classifySchema(target.schema, root);
  if (model.kind !== 'object' || !isRecord(seeded)) return seeded;
  const held = isRecord(current) ? current : {};
  const entries = Object.entries(seeded);
  const names = new Set(model.properties.map(([name]) => name));
  if (discriminator !== undefined) names.add(discriminator);
  for (const name of names) {
    const isTag = name === discriminator;
    if (!isTag && !Object.hasOwn(held, name)) continue;
    const allowed = propertyValues(target.schema, name, root);
    if (!isTag && (allowed === undefined || isAllowed(allowed, held[name]))) {
      entries.push([name, held[name]]);
      continue;
    }
    const fixed = fixedValue(allowed ?? []);
    if (fixed !== undefined) entries.push([name, fixed]);
  }
  // Built from entries so every property name, `__proto__` included, lands as an own key.
  return Object.fromEntries(entries);
}

/** Title-case a property name: `kind` → "Kind", `content_type` → "Content Type". */
function titleCaseName(name: string): string {
  return name
    .split(/[_\-\s]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * The variant picker's label. A discriminated union names the picker after the
 * discriminator property it sets — the property's schema `title` when a variant
 * declares one, else the property name title-cased — so the picker reads as the
 * field it is ("Kind", "Format"). Only a union without a discriminator falls
 * back to the generic "Variant".
 */
function pickerLabel(
  discriminator: string | undefined,
  variants: readonly UnionVariant[],
  root: JsonSchema,
): string {
  if (discriminator === undefined) return 'Variant';
  for (const variant of variants) {
    const { model } = classifySchema(variant.schema, root);
    const property = model.kind === 'object' ? ownValue(model.shape, discriminator) : undefined;
    if (property === undefined) continue;
    const title = property.title ?? resolveRef(property, root).title;
    if (typeof title === 'string' && title.length > 0) return title;
  }
  const cased = titleCaseName(discriminator);
  return cased.length > 0 ? cased : 'Variant';
}

interface ShownVariant {
  /** The index of the variant to show, or `-1` for none. */
  readonly index: number;
  /** Hand up a value of the variant at `index`, which stays shown. */
  readonly emit: (index: number, next: unknown) => void;
}

/** The variant on the screen: the one last picked or edited here, else the one `value` is in. */
function useShownVariant(
  model: Extract<FieldModel, { kind: 'union' }>,
  root: JsonSchema,
  value: unknown,
  onChange: (value: unknown) => void,
): ShownVariant {
  const { members } = model;
  const newest = useNewestValue(value, onChange);
  const [kept, setKept] = useState<{ members: object; index: number } | undefined>(undefined);
  if (newest.foreign && kept !== undefined) setKept(undefined);
  const index =
    kept?.members === members && !newest.foreign
      ? kept.index
      : shownVariantIndex(value, model, root);
  useLayoutEffect(() => {
    keepDrawnVariant(value, members, index);
  }, [value, members, index]);
  return {
    index,
    emit: (at, next) => {
      setKept({ members, index: at });
      keepDrawnVariant(next, members, at);
      newest.emit(next);
    },
  };
}

export function UnionField({
  node: FieldNode,
  heading,
  description,
  error,
  model,
  mayBeUnset,
  root,
  value,
  onChange,
  path,
  required,
  errors,
  idPrefix,
}: {
  node: FieldNodeComponent;
  heading: string;
  description: string | undefined;
  error: string | undefined;
  model: Extract<FieldModel, { kind: 'union' }>;
  mayBeUnset: boolean;
  root: JsonSchema;
  value: unknown;
  onChange: (value: unknown) => void;
  path: string;
  required: boolean;
  errors: SchemaFormErrors | undefined;
  idPrefix: string;
}): ReactNode {
  const { index, emit } = useShownVariant(model, root, value, onChange);
  const editVariant = (next: unknown): void => {
    emit(index, next);
  };
  const variantOptions = model.variants.map((variant, position) => ({
    value: String(position),
    label: variant.label,
  }));
  const options = mayBeUnset ? [NOT_SET_OPTION, ...variantOptions] : variantOptions;
  const switching = useSeedingAction(model.members);
  const selectVariant = (key: string): void => {
    if (key === NOT_SET_OPTION.value) {
      switching.clear();
      emit(-1, undefined);
      return;
    }
    const position = Number(key);
    const variant = model.variants[position];
    if (variant === undefined) return;
    const switched = switching.seed(() =>
      switchVariantValue(value, variant, model.discriminator, root),
    );
    if (switched.ok) emit(position, switched.value);
  };

  const active = index === -1 ? undefined : model.variants[index];
  const activeClassified = active === undefined ? undefined : classifySchema(active.schema, root);

  return (
    // At the form root the union sits inside a field the HOST already labels
    // and describes — a synthetic heading there is noise, so it is suppressed
    // exactly as a root object's is; nested unions keep theirs.
    <FieldGroup heading={heading} description={description} error={error} atRoot={path === ''}>
      <Field
        label={pickerLabel(model.discriminator, model.variants, root)}
        error={switching.failure}
      >
        <Select
          options={options}
          value={index === -1 ? unsetKey(mayBeUnset, value) : String(index)}
          placeholder="Select a variant…"
          onValueChange={selectVariant}
        />
      </Field>
      {activeClassified?.model.kind === 'object' ? (
        <div className={groupClass}>
          <ObjectFields
            node={FieldNode}
            properties={activeClassified.model.properties}
            shape={activeClassified.model.shape}
            requiredKeys={activeClassified.model.required}
            root={root}
            value={value}
            onChange={editVariant}
            path={path}
            errors={errors}
            idPrefix={idPrefix}
            skip={active?.tag === undefined ? undefined : model.discriminator}
            markRequired
          />
        </div>
      ) : active !== undefined ? (
        <FieldNode
          // A fresh field per variant: a text the last one refused is no work of this one.
          key={index}
          schema={active.schema}
          root={root}
          value={value}
          onChange={editVariant}
          path={path}
          label={active.label}
          // A templated text keeps its empty source, so the form can name the missing one.
          required={required || activeClassified?.model.kind === 'templated-text'}
          errors={errors}
          idPrefix={idPrefix}
        />
      ) : null}
    </FieldGroup>
  );
}
