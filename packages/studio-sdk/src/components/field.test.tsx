import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { describe, expect, it } from 'vitest';

import { Field, useOwnFault } from './field';
import { TextInput } from './inputs';

describe('Field', () => {
  it('appends a caller className to its own, and keeps the style prop', () => {
    const { container } = render(
      <Field label="Email" className="span-2" style={{ maxWidth: '20rem' }}>
        <TextInput />
      </Field>,
    );

    // Appended, never replacing: a field that lost `tai-field` by being
    // positioned would lose its whole layout with it.
    const field = container.querySelector('.tai-field');
    expect(field).toHaveClass('tai-field', 'span-2');
    expect((field as HTMLElement).style.maxWidth).toBe('20rem');
  });

  it('wears its own class alone when the caller names none', () => {
    const { container } = render(
      <Field label="Email">
        <TextInput />
      </Field>,
    );

    expect(container.querySelector('.tai-field')?.className).toBe('tai-field');
  });

  it('names the control it wraps from the visible label', () => {
    render(
      <Field label="Email">
        <TextInput />
      </Field>,
    );

    expect(screen.getByRole('textbox')).toHaveAccessibleName('Email');
  });

  it('keeps the label as the accessible name but visually hides it when hideLabel is set', () => {
    render(
      <Field label="Argument 2 expression" hideLabel>
        <TextInput />
      </Field>,
    );

    // The name still comes from the label — only its paint is dropped, so the
    // control stays addressable in a dense grid that shows no visible label.
    const control = screen.getByRole('textbox');
    expect(control).toHaveAccessibleName('Argument 2 expression');
    const label = screen.getByText('Argument 2 expression');
    expect(label).toHaveClass('tai-field-label', 'tai-visually-hidden');
    // The `<label for>` wiring is untouched, which is what preserves the name.
    expect(label.tagName).toBe('LABEL');
    expect(label).toHaveAttribute('for', control.getAttribute('id'));
  });

  it('paints the label by default (hideLabel off)', () => {
    render(
      <Field label="Email">
        <TextInput />
      </Field>,
    );
    expect(screen.getByText('Email')).not.toHaveClass('tai-visually-hidden');
  });

  it("marks a control under a nested Field invalid with the errored group Field's state", () => {
    render(
      <Field label="Tools" group error="pick a tool">
        <Field label="Add a tool">
          <TextInput />
        </Field>
      </Field>,
    );

    const control = screen.getByRole('textbox');
    expect(control).toHaveAttribute('aria-invalid', 'true');
    // The nested Field still names and describes its own control.
    expect(control).toHaveAccessibleName('Add a tool');
    expect(control).not.toHaveAttribute('aria-describedby');
  });

  it('marks no control under a nested Field when neither Field carries an error', () => {
    render(
      <Field label="Tools" group>
        <Field label="Add a tool">
          <TextInput />
        </Field>
      </Field>,
    );

    expect(screen.getByRole('textbox')).not.toHaveAttribute('aria-invalid');
  });
});

describe("a Field's message and a press", () => {
  const form = (error?: string) => (
    <>
      <Field label="Agents" {...(error === undefined ? {} : { error })}>
        <TextInput />
      </Field>
      <button type="button">Cancel</button>
    </>
  );
  const elsewhere = () => screen.getByRole('button', { name: 'Cancel' });

  function expectSaid(message: string): void {
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    const control = screen.getByRole('textbox');
    expect(control).toHaveAccessibleDescription(message);
    expect(control).toHaveAttribute('aria-invalid', 'true');
  }

  function expectNothingSaid(): void {
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const control = screen.getByRole('textbox');
    expect(control).not.toHaveAttribute('aria-describedby');
    expect(control).not.toHaveAttribute('aria-invalid');
  }

  it('says a message given while nothing is pressed at once', () => {
    const { rerender } = render(form());
    rerender(form('Enter a number'));
    expectSaid('Enter a number');
  });

  it.each([
    ['pointerup', fireEvent.pointerUp],
    ['pointercancel', fireEvent.pointerCancel],
    ['contextmenu', fireEvent.contextMenu],
  ])('says a message given during a press of the main button at its %s', (_name, end) => {
    const { rerender } = render(form());
    fireEvent.pointerDown(elsewhere(), { button: 0 });
    rerender(form('Enter a number'));
    expectNothingSaid();

    end(elsewhere());
    expectSaid('Enter a number');
  });

  it.each([
    ['middle', 1],
    ['right', 2],
  ])('says a message given after a press of the %s button at once', (_name, button) => {
    const { rerender } = render(form());
    fireEvent.pointerDown(elsewhere(), { button });
    rerender(form('Enter a number'));
    expectSaid('Enter a number');
  });

  it('keeps a message withdrawn during a press until the release', () => {
    const { rerender } = render(form('Enter a number'));
    fireEvent.pointerDown(elsewhere(), { button: 0 });
    rerender(form());
    expectSaid('Enter a number');

    fireEvent.pointerUp(elsewhere());
    expectNothingSaid();
  });

  it('says nothing of a message given and withdrawn during one press', () => {
    const { rerender } = render(form());
    fireEvent.pointerDown(elsewhere(), { button: 0 });
    rerender(form('Enter a number'));
    rerender(form());
    fireEvent.pointerUp(elsewhere());
    expectNothingSaid();
  });

  it('says a message given after the release at once, as a tap leaves its box', () => {
    const { rerender } = render(form());
    fireEvent.pointerDown(elsewhere(), { button: 0 });
    fireEvent.pointerUp(elsewhere());
    rerender(form('Enter a number'));
    expectSaid('Enter a number');
  });

  it('counts no press made while no Field is mounted', () => {
    const first = render(form());
    fireEvent.pointerDown(elsewhere(), { button: 0 });
    first.unmount();
    fireEvent.pointerDown(document.body, { button: 0 });

    const { rerender } = render(form());
    rerender(form('Enter a number'));
    expectSaid('Enter a number');
  });
});

it("says and withdraws a control's own fault in the update that brings it, before a frame is painted", () => {
  function Control({ fault }: { readonly fault: string | undefined }) {
    useOwnFault(fault);
    return <TextInput />;
  }
  const form = (fault?: string) => (
    <Field label="Agents">
      <Control fault={fault} />
    </Field>
  );
  const { rerender } = render(form());

  // Inside `act`, what is left for a later task has not run yet.
  act(() => {
    flushSync(() => {
      rerender(form('Enter a number'));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a number');
    flushSync(() => {
      rerender(form());
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

it("has marked its control invalid by the time a host's effect looks for it", () => {
  const seen: boolean[] = [];
  function Host({ refusal }: { readonly refusal?: string }) {
    useEffect(() => {
      if (refusal !== undefined)
        seen.push(document.querySelector('[aria-invalid="true"]') !== null);
    }, [refusal]);
    return (
      <Field label="Name" {...(refusal === undefined ? {} : { error: refusal })}>
        <TextInput />
      </Field>
    );
  }
  const { rerender } = render(<Host />);
  rerender(<Host refusal="Name taken" />);
  expect(seen).toEqual([true]);
});
