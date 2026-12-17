/**
 * The binding values the editor edits, one per kind of door. Every attach carries the
 * common part; a door that offers input injections composes its injection list in, which
 * makes the attach the api-client's `StateAttach`.
 */
import type { StateAttach } from '@tai42/api-client';

/** The part of a state attach every door carries: the state, its templates, subject, scope
 *  and updates. */
export type StateAttachBase = Omit<StateAttach, 'input_injections'>;

/** The binding of a door that offers no input injections. */
export interface StateBindingBase {
  states: StateAttachBase[];
}

/** A fresh attach of the common part: no state picked yet, subject and scope omitted. */
export function blankAttachBase(): StateAttachBase {
  return { state: '', templates: [], subject_expr: null, scope_expr: null, updates: [] };
}
