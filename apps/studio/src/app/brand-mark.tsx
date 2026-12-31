/**
 * The brand mark, matched to the active theme: the light mark's gradient runs to near-black
 * and is illegible on a dark ground, so the dark theme takes the dark variant. Decorative:
 * the text beside it carries the name.
 */
import { useTheme } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

export function BrandMark({
  size,
  className,
  style,
}: {
  size: number;
  className?: string;
  style?: CSSProperties;
}): ReactNode {
  const { theme } = useTheme();
  const src = theme === 'dark' ? '/tai42-logo-icon-dark.png' : '/tai42-logo-icon.png';
  return <img className={className} src={src} alt="" width={size} height={size} style={style} />;
}
