/** The sign-in submits while their own sign-in runs: each keeps the focus and sends once. */
import type { LoginMethod } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { expect, it, vi } from 'vitest';

import { KeyPasteForm, MethodView } from './login-method-view';

const method: LoginMethod = {
  shape: 'form',
  id: 'password',
  purpose: 'login',
  title: 'Sign in',
  submit_path: '/api/login/password',
  fields: [{ name: 'email', label: 'Email', secret: false, autocomplete: null }],
};

interface SubmitProps {
  readonly submitting: boolean;
  readonly onSubmit: () => void;
}

it.each<[string, (props: SubmitProps) => ReactNode]>([
  [
    'a login method',
    (props) => <MethodView method={method} values={{}} onFieldChange={vi.fn()} {...props} />,
  ],
  [
    'the pasted key',
    (props) => (
      <KeyPasteForm
        hasMethods={false}
        expanded
        keyValue="k"
        onKeyChange={vi.fn()}
        onOpen={vi.fn()}
        {...props}
      />
    ),
  ],
])('keeps the focus on the submit of %s while it runs, and sends once', async (_name, form) => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  function Host(): ReactNode {
    const [submitting, setSubmitting] = useState(false);
    return form({
      submitting,
      onSubmit: () => {
        onSubmit();
        setSubmitting(true);
      },
    });
  }
  render(<Host />);

  const button = screen.getByRole('button', { name: 'Sign in' });
  button.focus();
  await user.keyboard('{Enter}');

  expect(button).not.toHaveAttribute('disabled');
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).toHaveAccessibleName('Signing in…');
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  // The form's own Enter goes through the same button.
  await user.click(screen.getByLabelText(/^(Email|API key)$/));
  await user.keyboard('{Enter}');
  expect(onSubmit).toHaveBeenCalledTimes(1);
});
