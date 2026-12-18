/**
 * The state of the agent editor's skill-and-folder picker: where each read behind one of its
 * groups stands, and the add field's reading over its groups.
 */

/** Where one read of a picker stands. */
export type PickerReadState = 'loaded' | 'loading' | 'failed';

/**
 * A read is loaded once it holds data, a later re-read changing nothing of that; until then it
 * is loading while it fetches (its first read or a Retry's) and failed once its read failed.
 */
export function pickerReadState(read: {
  readonly data: unknown;
  readonly isFetching: boolean;
  readonly isError: boolean;
}): PickerReadState {
  if (read.data !== undefined) return 'loaded';
  return read.isError && !read.isFetching ? 'failed' : 'loading';
}

/** What the add field's reading counts of one group. */
export interface PickerGroupCount {
  readonly read: PickerReadState;
  /** The items its read gave, added or not. */
  readonly items: number;
  /** Its items not yet added. */
  readonly options: number;
}

/** The add field's three readings beyond its placeholder. */
export interface PickerFieldWords {
  readonly placeholder: string;
  /** Every group loaded, every item added. */
  readonly everyAdded: string;
  /** Every group loaded, no item. */
  readonly noItem: string;
}

export interface PickerFieldState {
  readonly text: string;
  readonly enabled: boolean;
}

/**
 * The add field: enabled with its placeholder while it has an option to add, and enabled reading
 * `everyAdded` once every read has loaded with each item added; disabled otherwise, reading
 * `noItem` where every read loaded no item, its placeholder while a read has not loaded.
 */
export function pickerFieldState(
  groups: readonly PickerGroupCount[],
  words: PickerFieldWords,
): PickerFieldState {
  if (groups.some((group) => group.options > 0)) {
    return { text: words.placeholder, enabled: true };
  }
  if (groups.some((group) => group.read !== 'loaded')) {
    return { text: words.placeholder, enabled: false };
  }
  return groups.some((group) => group.items > 0)
    ? { text: words.everyAdded, enabled: true }
    : { text: words.noItem, enabled: false };
}
