import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AddressCard, type AddressCardProps } from './AddressCard';
import { renderWithProviders } from './test-utils';

function show(overrides: Partial<AddressCardProps> = {}) {
  const props: AddressCardProps = {
    name: 'notes',
    address: 'https://notes.example.com',
    publishDomain: 'example.com',
    domain: '',
    onDomainChange: vi.fn(),
    savedDomain: null,
    error: undefined,
    readOnly: false,
    formId: 'settings',
    onRename: vi.fn(),
    ...overrides,
  };
  renderWithProviders(<AddressCard {...props} />, { client: {} });
  return props;
}

const domainField = () => screen.getByRole('textbox', { name: 'Custom domain' });

describe('AddressCard', () => {
  it('shows the address to copy and opens it in a new tab', () => {
    show();
    expect(screen.getByText('https://notes.example.com')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Copy' })).toBeVisible();
    const open = screen.getByRole('link', { name: 'Open' });
    expect(open).toHaveAttribute('href', 'https://notes.example.com/');
    expect(open).toHaveAttribute('target', '_blank');
  });

  it('says where to point a custom domain', () => {
    show();
    expect(domainField()).toHaveAccessibleDescription(
      'Point the domain at notes.example.com with a CNAME, or at the same addresses with A and AAAA records. It serves this publication as soon as its records point here.',
    );
  });

  it('hands on what is typed and the rename', async () => {
    const { onDomainChange, onRename } = show();
    await userEvent.type(domainField(), 'd');
    expect(onDomainChange).toHaveBeenCalledWith('d');
    await userEvent.click(screen.getByRole('button', { name: 'Rename…' }));
    expect(onRename).toHaveBeenCalledOnce();
  });

  it('says the domain a save stored', () => {
    show({ domain: 'docs.example.org', savedDomain: 'docs.example.org' });
    expect(screen.getByRole('status')).toHaveTextContent(
      "docs.example.org is this publication's custom domain.",
    );
  });

  it('shows a refusal of the domain under its field', () => {
    show({ domain: 'nope', error: 'nope is not a host name.' });
    expect(domainField()).toBeInvalid();
    expect(screen.getByRole('alert')).toHaveTextContent('nope is not a host name.');
  });

  it('offers a reader neither a change of the domain nor a rename', () => {
    show({ readOnly: true, onRename: undefined });
    expect(domainField()).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Rename…' })).not.toBeInTheDocument();
  });
});
