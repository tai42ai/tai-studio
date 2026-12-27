/**
 * Pure catalog helpers — resolve the template jq an attached state offers, with the
 * name-collision rule shared by every layer: an unqualified name that TWO attached
 * templates declare is ambiguous, so both are offered attachment-qualified as
 * `template.name`; a name only one template declares stays bare.
 */
import type { StateBindingBase } from './binding-value';
import type { BindingTemplateJqOption, BindingTemplateOption } from './types';

/** One template jq of an attached template, resolved to the reference a binding stores. */
export interface ResolvedTemplateJq extends BindingTemplateJqOption {
  /** The owning template. */
  readonly template: string;
  /** The reference a binding writes: `name`, or `template.name` when ambiguous. */
  readonly ref: string;
}

/**
 * Every template jq the given attached templates offer for a purpose (or all
 * purposes when `purpose` is omitted), each carrying the reference a binding stores.
 */
export function resolveTemplateJq(
  templateNames: readonly string[],
  catalog: readonly BindingTemplateOption[],
  purpose?: 'input' | 'update',
): ResolvedTemplateJq[] {
  const chosen = catalog.filter((template) => templateNames.includes(template.name));
  const counts = new Map<string, number>();
  for (const template of chosen) {
    for (const jq of template.templateJq) {
      if (purpose !== undefined && jq.purpose !== purpose) continue;
      counts.set(jq.name, (counts.get(jq.name) ?? 0) + 1);
    }
  }
  const resolved: ResolvedTemplateJq[] = [];
  for (const template of chosen) {
    for (const jq of template.templateJq) {
      if (purpose !== undefined && jq.purpose !== purpose) continue;
      const ambiguous = (counts.get(jq.name) ?? 0) > 1;
      resolved.push({
        ...jq,
        template: template.name,
        ref: ambiguous ? `${template.name}.${jq.name}` : jq.name,
      });
    }
  }
  return resolved;
}

/** Find one resolved template jq by the reference a binding stores. */
export function findByRef(
  ref: string,
  resolved: readonly ResolvedTemplateJq[],
): ResolvedTemplateJq | undefined {
  return resolved.find((entry) => entry.ref === ref);
}

/** One `input` template jq of a template attached on a state: what a `tjq_…` call names. */
export interface TemplateJqTarget {
  /** The attached state. */
  readonly state: string;
  /** The template attached on it that declares the jq. */
  readonly template: string;
  /** The jq name the template declares. */
  readonly name: string;
}

/**
 * A host's naming of template jq calls: the call name (the identifier after `tjq_`) of
 * one attached `input` jq, given the whole binding the editor holds. The naming must give
 * distinct targets of the binding distinct names, so a call reads back to one target
 * ({@link resolveNamedCall}).
 */
export type TemplateCallNaming = (target: TemplateJqTarget, binding: StateBindingBase) => string;

/**
 * Resolve a call name a host naming gives back to the attached state and the ref that
 * state's row stores, by naming every `input` jq the binding attaches; `null` when the
 * naming gives no attached jq that name.
 */
export function resolveNamedCall(
  callName: string,
  binding: StateBindingBase,
  catalog: readonly BindingTemplateOption[],
  naming: TemplateCallNaming,
): { readonly state: string; readonly ref: string } | null {
  for (const attach of binding.states) {
    for (const entry of resolveTemplateJq(attach.templates, catalog, 'input')) {
      const target = { state: attach.state, template: entry.template, name: entry.name };
      if (naming(target, binding) === callName) return { state: attach.state, ref: entry.ref };
    }
  }
  return null;
}
