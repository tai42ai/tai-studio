/**
 * Hands the shell's navigation to the routed tree, and hands it anew once the plugins'
 * load ends: a holder kind resolves through what the plugins registered, so a reader
 * drawn before then is drawn again with the links they brought.
 */
import { type NavigationContextValue, NavigationProvider } from '@tai42/studio-sdk';
import { usePluginContributions } from '@tai42/studio-sdk/host';
import { type ReactNode, useMemo } from 'react';

export function ShellNavigationProvider({
  navigation,
  children,
}: {
  readonly navigation: NavigationContextValue;
  readonly children: ReactNode;
}): ReactNode {
  const loaded = usePluginContributions().status === 'ready';
  // The registry fills in place, so only a new value tells the readers it changed.
  const value = useMemo(() => (loaded ? { ...navigation } : navigation), [loaded, navigation]);
  return <NavigationProvider value={value}>{children}</NavigationProvider>;
}
