/**
 * Pure catalog helpers — resolve the template jq an attached state offers, with the
 * name-collision rule shared by every layer: an unqualified name that TWO templates
 * declare is ambiguous, so both are offered template-qualified as `template.name`; a name
 * only one template declares stays bare.
 */
import type { StateBindingBase } from './binding-value';
import type { BindingStateOption, BindingTemplateJqOption, BindingTemplateOption } from './types';

/** One template jq of an attached template, resolved to the reference a binding stores. */
export interface ResolvedTemplateJq extends BindingTemplateJqOption {
  /** The owning template. */
  readonly template: string;
  /** The reference a binding writes: `name`, or `template.name` when ambiguous. */
  readonly ref: string;
}

/**
 * The templates whose programs a row of an attach may name, as the platform reads a name:
 * every one attached to its state, and each checked one of the catalog not attached yet.
 */
export function namedTemplates(
  checked: readonly string[],
  state: BindingStateOption | undefined,
  catalog: readonly BindingTemplateOption[],
): BindingTemplateOption[] {
  const attached = state?.attachments?.status === 'ready' ? state.attachments.templates : [];
  const names = new Set(attached.map((template) => template.name));
  const toAttach = catalog.filter(
    (template) => checked.includes(template.name) && !names.has(template.name),
  );
  return [...attached, ...toAttach];
}

/**
 * The template jq of `templates` for a purpose (or all purposes when `purpose` is omitted),
 * each carrying the reference a binding stores. A name is counted over every template jq of
 * `templates`, whatever its purpose.
 */
export function resolveTemplateJq(
  templates: readonly BindingTemplateOption[],
  purpose?: 'input' | 'update',
): ResolvedTemplateJq[] {
  const all = templates.flatMap((template) =>
    template.templateJq.map((jq) => ({ ...jq, template: template.name })),
  );
  const counts = new Map<string, number>();
  for (const jq of all) counts.set(jq.name, (counts.get(jq.name) ?? 0) + 1);
  return all
    .filter((jq) => purpose === undefined || jq.purpose === purpose)
    .map((jq) => ({ ...jq, ref: counts.get(jq.name) === 1 ? jq.name : qualified(jq) }));
}

function qualified(jq: { readonly template: string; readonly name: string }): string {
  return `${jq.template}.${jq.name}`;
}

/**
 * Find the template jq a stored reference names: `template.name` in every case, a plain
 * `name` where one template jq alone bears it.
 */
export function findByRef(
  ref: string,
  resolved: readonly ResolvedTemplateJq[],
): ResolvedTemplateJq | undefined {
  return resolved.find((entry) => entry.ref === ref || qualified(entry) === ref);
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
 * state's row stores, by naming every `input` jq a row of the binding may name; `null` when
 * the naming gives none of them that name.
 */
export function resolveNamedCall(
  callName: string,
  binding: StateBindingBase,
  statesCatalog: readonly BindingStateOption[],
  templatesCatalog: readonly BindingTemplateOption[],
  naming: TemplateCallNaming,
): { readonly state: string; readonly ref: string } | null {
  for (const attach of binding.states) {
    const state = statesCatalog.find((option) => option.name === attach.state);
    const templates = namedTemplates(attach.templates, state, templatesCatalog);
    for (const entry of resolveTemplateJq(templates, 'input')) {
      const target = { state: attach.state, template: entry.template, name: entry.name };
      if (naming(target, binding) === callName) return { state: attach.state, ref: entry.ref };
    }
  }
  return null;
}
