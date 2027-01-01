/**
 * What the shell hands the Agents page for a tab whose content another feature owns. The page
 * draws the header, the tab list and the line of a refused write; the tab fills them.
 */
import type { ComponentType, RefObject } from 'react';

import type { WriteFailureProps } from '../components/write-failure';
import type { WriteLineEnds } from '../hooks/useWriteLine';
import type { RouteSearch } from './types';

export interface HandedTabProps {
  readonly search: RouteSearch<'agents'>;
  /** The page's line of a write refused once what sent it is gone. */
  readonly ends: WriteLineEnds;
}

export interface HandedTabPageProps extends HandedTabProps {
  /** For the page's own title, which takes the focus when the person moves to it. */
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  /** The refusal standing on this page, drawn under its header. */
  readonly refusalLine: WriteFailureProps | null;
}

export interface HandedTab {
  /** The line under the page's title. */
  readonly Description: ComponentType;
  /** The header's actions, or the line that stands where the caller has none. */
  readonly Actions: ComponentType<HandedTabProps>;
  /** The tab's panel. */
  readonly Content: ComponentType<HandedTabProps>;
  /**
   * The page of the one item the address names, in place of the header and the tabs. It stays
   * mounted as the address moves to another item: what belongs to one alone is keyed inside it.
   */
  readonly Page: ComponentType<HandedTabPageProps>;
}
