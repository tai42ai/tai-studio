/** One core nav row: a page the Studio holds, under its label and icon. */
import { AppLink, NAV_ICONS, ROUTE_LABELS } from '@tai42/studio-sdk';
import { useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { type FeatureToken, PATH } from './routes';

/** The style of a nav row list. */
export const navListStyle = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'grid',
  gap: '2px',
} as const;

export function NavItem({ token }: { token: FeatureToken }): ReactNode {
  const { pathname } = useLocation();
  const isActive = pathname === PATH[token];
  const Icon = NAV_ICONS[token];
  return (
    <li>
      <AppLink to={token} className="tai-nav-link" aria-current={isActive ? 'page' : undefined}>
        <Icon />
        <span>{ROUTE_LABELS[token]}</span>
      </AppLink>
    </li>
  );
}
