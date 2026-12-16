import type { TemplatedText } from '@tai42/api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { SubjectScopeFields } from './SubjectScopeFields';

/** A controlled harness so a typed value accumulates as it would under a real parent. */
function Harness({
  onSubject = () => undefined,
  onScope = () => undefined,
}: {
  readonly onSubject?: (value: TemplatedText | null) => void;
  readonly onScope?: (value: TemplatedText | null) => void;
}) {
  const [subject, setSubject] = useState<TemplatedText | null>({ content: 'seed' });
  const [scope, setScope] = useState<TemplatedText | null>({ content: 'seed' });
  return (
    <SubjectScopeFields
      subjectExpr={subject}
      scopeExpr={scope}
      onSubjectChange={(next) => {
        setSubject(next);
        onSubject(next);
      }}
      onScopeChange={(next) => {
        setScope(next);
        onScope(next);
      }}
    />
  );
}

describe('SubjectScopeFields', () => {
  it('renders the subject and scope help copy', () => {
    render(
      <SubjectScopeFields
        subjectExpr={null}
        scopeExpr={null}
        onSubjectChange={vi.fn()}
        onScopeChange={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "Optional. The record key this binding reads and updates: a key string, or a full subject object. Left blank, the run's context gives it (on a conversation route, the conversation); a run whose context gives none is refused.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Optional. A jq condition; when it is false this state is skipped for the run.',
      ),
    ).toBeInTheDocument();
  });

  it('reports subject edits as inline content', async () => {
    const user = userEvent.setup();
    const onSubjectChange = vi.fn();
    render(
      <SubjectScopeFields
        subjectExpr={null}
        scopeExpr={null}
        onSubjectChange={onSubjectChange}
        onScopeChange={vi.fn()}
      />,
    );
    await user.type(screen.getByRole('textbox', { name: 'Subject' }), '.id');
    expect(onSubjectChange).toHaveBeenLastCalledWith({ content: '.id' });
  });

  it('reports a non-blank scope as inline content and a cleared scope as null', async () => {
    const user = userEvent.setup();
    const onScope = vi.fn();
    render(<Harness onScope={onScope} />);
    const scope = screen.getByRole('textbox', { name: 'Scope' });
    await user.clear(scope);
    expect(onScope).toHaveBeenLastCalledWith(null);
    await user.type(scope, '.t');
    expect(onScope).toHaveBeenLastCalledWith({ content: '.t' });
  });

  it('reports a cleared subject as null (omitted)', async () => {
    const user = userEvent.setup();
    const onSubject = vi.fn();
    render(<Harness onSubject={onSubject} />);
    const subject = screen.getByRole('textbox', { name: 'Subject' });
    await user.clear(subject);
    expect(onSubject).toHaveBeenLastCalledWith(null);
    await user.type(subject, '.k');
    expect(onSubject).toHaveBeenLastCalledWith({ content: '.k' });
  });

  it('authors the subject as a stored template when the stored source is chosen', async () => {
    const user = userEvent.setup();
    const onSubjectChange = vi.fn();
    render(
      <SubjectScopeFields
        subjectExpr={null}
        scopeExpr={null}
        onSubjectChange={onSubjectChange}
        onScopeChange={vi.fn()}
        templates={{ templates: [{ id: 'subject_key' }] }}
      />,
    );
    const subjectSource = screen.getByRole('radiogroup', { name: 'Subject source' });
    await user.click(within(subjectSource).getByRole('radio', { name: 'Stored template' }));
    await user.click(screen.getByRole('combobox', { name: 'Subject' }));
    await user.click(await screen.findByRole('option', { name: 'subject_key' }));
    expect(onSubjectChange).toHaveBeenLastCalledWith({ id: 'subject_key' });
  });
});
