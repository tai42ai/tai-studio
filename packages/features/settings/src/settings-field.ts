/**
 * The pure per-field helpers for the schema-driven Settings tab: value coercion for
 * the input controls and the label/placeholder rules.
 */
import type { SettingsSchema } from '@tai42/api-client';

export type SettingsGroup = SettingsSchema['groups'][number];
export type SettingsFieldModel = SettingsGroup['fields'][number];

/** Render a scalar field value as the string an input control shows. */
export function toText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/** The texts the server reads as true, in any case. */
const TRUE_TEXTS: ReadonlySet<unknown> = new Set(['1', 'true', 't', 'yes', 'y', 'on']);

/** Whether the server reads a field value as true, for a checkbox. */
export function toBool(value: unknown): boolean {
  return value === true || (typeof value === 'string' && TRUE_TEXTS.has(value.toLowerCase()));
}

/** True when a field is a reference to another settings group (non-editable). */
export function isNestedRef(field: SettingsFieldModel): boolean {
  return field.nested_group !== null && field.env_var === '';
}

/**
 * True when the deployment's own environment sets the field: its value belongs to the
 * deployment, so the field is shown locked and never edited here.
 */
export function isDeploymentSet(field: SettingsFieldModel): boolean {
  return field.value_source === 'deployment';
}

/** The visible label — a required field carries a trailing marker. */
export function labelOf(field: SettingsFieldModel): string {
  return field.required ? `${field.name} *` : field.name;
}

/**
 * The placeholder shown for an unset field. A field whose declared default is null
 * (no hidden localhost fallback — the None-default doctrine) shows an em-dash, so an
 * empty input reads honestly as "no value, no default" rather than a blank that
 * could imply a silent default.
 */
export function placeholderOf(field: SettingsFieldModel): string {
  return field.default === null || field.default === undefined ? '—' : toText(field.default);
}
