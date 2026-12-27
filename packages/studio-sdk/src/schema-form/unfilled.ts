/**
 * Whether nothing is filled in a value of a form: no value, a blank text the field does not
 * list as a choice, a list or an object in which nothing is filled in. A yes/no and a number
 * are always filled in, and so is a null: whether it may stand is the schema's to say. A field
 * its object hides was not asked for, so it fills in nothing.
 */
import { isRecord, ownValue } from '../guards';
import { classifySchema } from './classify';
import type { FieldModel } from './field-model';
import type { JsonSchema } from './types';
import { activeVariantIndex } from './union';
import { isFieldVisible } from './visibility';

/** Whether `blank` is one of the choices `schema` lists. */
function offers(blank: string, schema: JsonSchema, root: JsonSchema): boolean {
  const { model } = classifySchema(schema, root);
  if (model.kind === 'union') return model.variants.some((one) => offers(blank, one.schema, root));
  if (model.kind === 'enum') return model.options.some((option) => option.value === blank);
  return model.kind === 'const' && model.value === blank;
}

/** The field a list or an object `value` of `schema` is drawn as, a union's active variant. */
function modelOf(
  value: unknown,
  schema: JsonSchema | undefined,
  root: JsonSchema,
): FieldModel | undefined {
  if (schema === undefined) return undefined;
  const { model } = classifySchema(schema, root);
  if (model.kind !== 'union') return model;
  const active = activeVariantIndex(value, model.variants, model.discriminator, root);
  return modelOf(value, model.variants[active]?.schema, root);
}

export function isUnfilled(
  value: unknown,
  schema: JsonSchema | undefined,
  root: JsonSchema,
): boolean {
  if (value === undefined) return true;
  if (typeof value === 'string' && value.trim() === '') {
    return schema === undefined || !offers(value, schema, root);
  }
  if (Array.isArray(value)) {
    const model = modelOf(value, schema, root);
    if (model?.kind === 'multiselect') {
      return value.every(
        (pick) =>
          isUnfilled(pick, undefined, root) &&
          !model.options.some(({ value: one }) => one === pick),
      );
    }
    const items = model?.kind === 'array' ? model.items : undefined;
    return value.every((item) => isUnfilled(item, items, root));
  }
  if (!isRecord(value)) return false;
  const model = modelOf(value, schema, root);
  return Object.entries(value).every(([name, held]) => {
    if (model?.kind === 'record') return isUnfilled(held, model.values, root);
    const field = model?.kind === 'object' ? ownValue(model.shape, name) : undefined;
    return (field !== undefined && !isFieldVisible(field, value)) || isUnfilled(held, field, root);
  });
}
