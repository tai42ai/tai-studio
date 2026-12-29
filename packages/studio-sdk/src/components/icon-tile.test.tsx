/**
 * The icon tile renders a safe thumbnail or falls back to the monogram: an unsafe or absent
 * URL never becomes an image source.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { IconTile, monogramInitials } from './icon-tile';

describe('monogramInitials', () => {
  it('takes up to two uppercase initials', () => {
    expect(monogramInitials('Toolbox Pro Max')).toBe('TP');
  });

  it('returns a placeholder when there are no words', () => {
    expect(monogramInitials('   ')).toBe('?');
  });
});

describe('IconTile', () => {
  it('renders a thumbnail image for a safe http(s) url', () => {
    const { container } = render(
      <IconTile iconUrl="https://cdn.example/icon.png" title="Toolbox" />,
    );
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute('src', 'https://cdn.example/icon.png');
  });

  it('falls back to the monogram when the image fails to load', () => {
    const { container } = render(
      <IconTile iconUrl="https://cdn.example/missing.png" title="Toolbox Pro" />,
    );
    const img = container.querySelector('img');
    if (img === null) throw new Error('expected a thumbnail image');
    fireEvent.error(img);
    // the broken image is replaced by the monogram, never left as a broken glyph
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('TP')).toBeInTheDocument();
  });

  it('renders a monogram when the url is null', () => {
    const { container } = render(<IconTile iconUrl={null} title="Toolbox Pro" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('TP')).toBeInTheDocument();
  });

  it('renders a monogram (never an image) for an unsafe url', () => {
    const { container } = render(<IconTile iconUrl="javascript:alert(1)" title="Toolbox" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('T')).toBeInTheDocument();
  });

  it('renders the monogram on a branded tile: tile radius, token colours, no font shorthand', () => {
    render(<IconTile iconUrl={null} title="Toolbox Pro" />);
    const tile = screen.getByText('TP');
    const styleAttr = tile.getAttribute('style') ?? '';
    // The tile corner, not the generic md radius.
    expect(tile.style.borderRadius).toBe('var(--tai-radius-tile)');
    // Branded ground + ink from tokens (never a literal colour).
    expect(tile.style.background).toBe('var(--tai-color-accent-tint)');
    expect(tile.style.color).toBe('var(--tai-color-accent-on-tint)');
    // The banned `font:` shorthand resets the line-height a text token carries;
    // family/size/weight sit on their own longhands instead.
    expect(styleAttr).not.toMatch(/(?:^|;)\s*font\s*:/);
    expect(tile.style.fontFamily).toBe('var(--tai-font-sans)');
  });
});
