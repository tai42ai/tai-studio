/**
 * Renders the property fields of an object schema, one `node` per property, and records
 * the object's `shape` as expanded for every field below it (see
 * {@link ExpandedShapesContext}). Each child's edits are folded back into an immutable copy of the object value; an optional `skip` omits a property (used for a union's
 * discriminator tag, which the variant picker owns). The first edit in an object the
 * value does not hold brings the object's required fixed values, which nobody can type.
 */
import { type ReactNode, useContext, useMemo } from 'react';

import { isRecord, ownValue } from '../guards';
import { ExpandedShapesContext } from './context';
import { DateRangeField, dateRangePairs } from './date-range-field';
import { requiredFixedValues } from './default-value';
import type { FieldNodeComponent } from './field-node';
import { useKeyedCallbacks } from './keyed-callbacks';
import { useNewestValue } from './newest-value';
import { fieldDrawingOrder } from './page-elements';
import { boundRangeEnds } from './range-floor';
import type { FieldWords, JsonSchema, SchemaFormErrors } from './types';
import { isFieldVisible } from './visibility';

export function ObjectFields({
  node: FieldNode,
  properties: declaredProperties,
  shape,
  requiredKeys,
  root,
  value,
  onChange,
  path,
  errors,
  idPrefix,
  skip,
  markRequired = false,
  fieldWording,
}: {
  node: FieldNodeComponent;
  properties: readonly (readonly [string, JsonSchema])[];
  /** The object model's `shape`: the group a field's visibility is judged in, recorded as
   *  expanded for the fields below. */
  shape: Readonly<Record<string, JsonSchema>>;
  requiredKeys: ReadonlySet<string>;
  root: JsonSchema;
  value: unknown;
  onChange: (value: unknown) => void;
  path: string;
  errors: SchemaFormErrors | undefined;
  idPrefix: string;
  skip: string | undefined;
  /** Mark each required property's label with the DS required marker. */
  markRequired?: boolean;
  /**
   * Per-property words, keyed by property name. Handed to the root form's object only;
   * a property that draws as a select shows its entry's `choiceLabel` as the
   * select placeholder, and a list or map property draws its entry's words. Absent for
   * nested objects.
   */
  fieldWording?: Readonly<Record<string, FieldWords>>;
}): ReactNode {
  const obj = objectOf(value);
  const newest = useNewestValue(value, onChange);
  // Each range END draws bounded by its START's current date (`boundRangeEnds`).
  const properties = boundRangeEnds(declaredProperties, obj, root);
  const above = useContext(ExpandedShapesContext);
  const expanded = useMemo(() => new Set(above).add(shape), [above, shape]);
  const changeFor = useKeyedCallbacks<string, unknown>(
    (name, next) => {
      const held = newest.read();
      const base = isRecord(held) ? held : requiredFixedValues(shape, requiredKeys, root);
      newest.emit(setKey(base, name, next));
    },
    properties.map(([name]) => name),
  );
  // A drawable date-range pair renders as ONE DateRangeField at the START's slot; the
  // END is skipped. The pairing is `dateRangePairs`, the one definition every surface
  // shares. Properties here are one page's, so the "same page" rule holds by construction.
  // A pair's `timeOf` times draw inside its group, so they are skipped too. The fields
  // walk in `fieldDrawingOrder`: each time right after its date, wherever it is declared.
  const pairs = dateRangePairs(properties);
  const pairByStart = new Map(pairs.map((pair) => [pair.startName, pair]));
  const skipped = new Set(
    pairs.flatMap((pair) =>
      [pair.endName, pair.startTimeName, pair.endTimeName].filter(
        (name): name is string => name !== undefined,
      ),
    ),
  );
  const schemaByName = new Map(properties);
  const drawn = fieldDrawingOrder(
    properties.map(([name]) => name),
    Object.fromEntries(properties),
  );
  const childPathOf = (name: string): string => (path === '' ? name : `${path}.${name}`);
  const fieldOf = (name: string, propSchema: JsonSchema): ReactNode => (
    <FieldNode
      key={name}
      schema={propSchema}
      root={root}
      value={ownValue(obj, name)}
      onChange={changeFor(name)}
      path={childPathOf(name)}
      label={name}
      required={requiredKeys.has(name)}
      markRequired={markRequired}
      errors={errors}
      idPrefix={idPrefix}
      choiceLabel={ownValue(fieldWording, name)?.choiceLabel}
      words={ownValue(fieldWording, name)}
    />
  );
  const timeOf = (name: string | undefined, propSchema: JsonSchema | undefined): ReactNode =>
    name === undefined || propSchema === undefined ? null : fieldOf(name, propSchema);
  return (
    <ExpandedShapesContext.Provider value={expanded}>
      {drawn.map((name) => {
        const propSchema = schemaByName.get(name);
        if (propSchema === undefined) return null;
        if (skip !== undefined && name === skip) return null;
        if (skipped.has(name)) return null;
        // A field hidden by its `visibleWhen` predicate is not rendered; the
        // validator skips it in step, so a hidden field is neither shown nor required.
        if (!isFieldVisible(name, shape, obj)) return null;
        const pair = pairByStart.get(name);
        if (pair !== undefined) {
          return (
            <DateRangeField
              key={name}
              pair={pair}
              startValue={ownValue(obj, pair.startName)}
              endValue={ownValue(obj, pair.endName)}
              startRequired={requiredKeys.has(pair.startName)}
              endRequired={requiredKeys.has(pair.endName)}
              markRequired={markRequired}
              startError={ownValue(errors, childPathOf(pair.startName))}
              endError={ownValue(errors, childPathOf(pair.endName))}
              startWords={ownValue(fieldWording, pair.startName)}
              endWords={ownValue(fieldWording, pair.endName)}
              onChangeStart={changeFor(pair.startName)}
              onChangeEnd={changeFor(pair.endName)}
              startTime={timeOf(pair.startTimeName, pair.startTimeSchema)}
              endTime={timeOf(pair.endTimeName, pair.endTimeSchema)}
            />
          );
        }
        return fieldOf(name, propSchema);
      })}
    </ExpandedShapesContext.Provider>
  );
}

function objectOf(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function setKey(
  obj: Record<string, unknown>,
  name: string,
  next: unknown,
): Record<string, unknown> {
  if (next === undefined) {
    const { [name]: _removed, ...rest } = obj;
    return rest;
  }
  return { ...obj, [name]: next };
}
