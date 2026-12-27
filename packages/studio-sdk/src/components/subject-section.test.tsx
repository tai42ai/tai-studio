/**
 * The shared subject sub-form: the `buildSubject` parse (untouched → no subject, fully
 * filled → a subject, partial → a loud refusal), the target-option mapping, the field
 * state hook, and the presentational section's collapsed/expanded render with its
 * host-supplied copy and its searchable target.
 */
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  buildSubject,
  SUBJECT_INCOMPLETE_MESSAGE,
  SubjectSection,
  type SubjectTargetsRead,
  toSubjectTargetOptions,
  useSubjectFields,
} from './subject-section';

describe('buildSubject', () => {
  it('sends no subject when the sub-form is untouched', () => {
    expect(buildSubject({ target: '', kind: '', key: '' })).toEqual({ ok: true, subject: null });
  });

  it('builds a subject when target, kind and key are all filled', () => {
    expect(buildSubject({ target: 'agent:assistant', kind: 'person', key: 'a-42' })).toEqual({
      ok: true,
      subject: { target_kind: 'agent', target_name: 'assistant', kind: 'person', key: 'a-42' },
    });
  });

  it('splits only on the first colon so a target name may contain one', () => {
    expect(buildSubject({ target: 'tool:a:b', kind: 'k', key: 'v' })).toEqual({
      ok: true,
      subject: { target_kind: 'tool', target_name: 'a:b', kind: 'k', key: 'v' },
    });
  });

  it('refuses a partial subject (a target but no kind/key)', () => {
    expect(buildSubject({ target: 'agent:assistant', kind: '', key: '' })).toEqual({
      ok: false,
      message: SUBJECT_INCOMPLETE_MESSAGE,
    });
  });

  it('refuses a kind/key with no target', () => {
    expect(buildSubject({ target: '', kind: 'person', key: 'a-42' })).toEqual({
      ok: false,
      message: SUBJECT_INCOMPLETE_MESSAGE,
    });
  });

  it('refuses a target with an empty kind segment (a leading colon)', () => {
    expect(buildSubject({ target: ':assistant', kind: 'person', key: 'a-42' })).toEqual({
      ok: false,
      message: SUBJECT_INCOMPLETE_MESSAGE,
    });
  });
});

describe('toSubjectTargetOptions', () => {
  it('maps routes to `kind:name` values with a `kind · name` label', () => {
    expect(
      toSubjectTargetOptions([
        { target_kind: 'agent', target_name: 'assistant' },
        { target_kind: 'tool', target_name: 'echo' },
      ]),
    ).toEqual([
      { value: 'agent:assistant', label: 'agent · assistant' },
      { value: 'tool:echo', label: 'tool · echo' },
    ]);
  });

  it('offers a target once when several routes share it', () => {
    expect(
      toSubjectTargetOptions([
        { target_kind: 'tool', target_name: 'echo' },
        { target_kind: 'agent', target_name: 'assistant' },
        { target_kind: 'tool', target_name: 'echo' },
      ]),
    ).toEqual([
      { value: 'tool:echo', label: 'tool · echo' },
      { value: 'agent:assistant', label: 'agent · assistant' },
    ]);
  });
});

describe('useSubjectFields', () => {
  it('starts collapsed and empty and updates each field', () => {
    const { result } = renderHook(() => useSubjectFields());
    expect(result.current.open).toBe(false);
    expect(result.current.target).toBe('');
    act(() => {
      result.current.setOpen(true);
      result.current.setTarget('agent:assistant');
      result.current.setKind('person');
      result.current.setKey('a-42');
      result.current.setError('nope');
    });
    expect(result.current.open).toBe(true);
    expect(result.current.target).toBe('agent:assistant');
    expect(result.current.kind).toBe('person');
    expect(result.current.key).toBe('a-42');
    expect(result.current.error).toBe('nope');
  });
});

/** A settled targets read listing `routes`. */
function listedTargets(
  routes: readonly { readonly target_kind: string; readonly target_name: string }[],
): SubjectTargetsRead {
  return {
    data: { items: routes },
    isPending: false,
    isLoadingError: false,
    error: null,
    refetch: () => Promise.resolve(),
  };
}

const SECTION_COPY = {
  caption: 'Track the run’s result on a subject.',
  targetPlaceholder: 'No subject',
  subjectKeyDescription: 'A literal key within the subject family.',
} as const;

describe('SubjectSection', () => {
  it('renders only the toggle while collapsed', () => {
    render(
      <SubjectSection
        open={false}
        onToggle={vi.fn()}
        target=""
        onTargetChange={vi.fn()}
        kind=""
        onKindChange={vi.fn()}
        subjectKey=""
        onKeyChange={vi.fn()}
        error={null}
        targets={listedTargets([])}
        {...SECTION_COPY}
      />,
    );
    expect(screen.getByRole('button', { name: 'Subject (optional)' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByLabelText('Subject kind')).toBeNull();
  });

  it('renders the fields, caption and error while expanded', () => {
    render(
      <SubjectSection
        open
        onToggle={vi.fn()}
        target=""
        onTargetChange={vi.fn()}
        kind=""
        onKindChange={vi.fn()}
        subjectKey=""
        onKeyChange={vi.fn()}
        error={SUBJECT_INCOMPLETE_MESSAGE}
        targets={listedTargets([{ target_kind: 'agent', target_name: 'assistant' }])}
        {...SECTION_COPY}
      />,
    );
    expect(screen.getByText(SECTION_COPY.caption)).toBeInTheDocument();
    expect(screen.getByLabelText('Subject kind')).toBeInTheDocument();
    expect(screen.getByLabelText('Subject key')).toBeInTheDocument();
    expect(screen.getByText(SECTION_COPY.subjectKeyDescription)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(SUBJECT_INCOMPLETE_MESSAGE);
  });

  it('shows the error while collapsed, and once when the section opens', () => {
    const section = (open: boolean) => (
      <SubjectSection
        open={open}
        onToggle={vi.fn()}
        target=""
        onTargetChange={vi.fn()}
        kind="person"
        onKindChange={vi.fn()}
        subjectKey=""
        onKeyChange={vi.fn()}
        error={SUBJECT_INCOMPLETE_MESSAGE}
        targets={listedTargets([])}
        {...SECTION_COPY}
      />
    );
    const { rerender } = render(section(false));
    expect(screen.getByRole('alert')).toHaveTextContent(SUBJECT_INCOMPLETE_MESSAGE);
    expect(screen.queryByLabelText('Subject kind')).toBeNull();

    rerender(section(true));
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByLabelText('Subject kind')).toHaveValue('person');
  });

  it('searches the targets and reports the one chosen', async () => {
    const user = userEvent.setup({ delay: null });
    const onTargetChange = vi.fn();
    render(
      <SubjectSection
        open
        onToggle={vi.fn()}
        target=""
        onTargetChange={onTargetChange}
        kind=""
        onKindChange={vi.fn()}
        subjectKey=""
        onKeyChange={vi.fn()}
        error={null}
        targets={listedTargets([
          { target_kind: 'agent', target_name: 'assistant' },
          { target_kind: 'tool', target_name: 'relay' },
        ])}
        {...SECTION_COPY}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Target' }));
    await user.type(screen.getByRole('combobox', { name: 'Search targets' }), 'RELAY');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'tool · relay',
    ]);
    await user.keyboard('{Enter}');
    expect(onTargetChange).toHaveBeenCalledWith('tool:relay');
  });

  it('draws the host key field in place of the text key, with the rest unchanged', () => {
    render(
      <SubjectSection
        open
        onToggle={vi.fn()}
        target=""
        onTargetChange={vi.fn()}
        kind=""
        onKindChange={vi.fn()}
        error={null}
        targets={listedTargets([{ target_kind: 'agent', target_name: 'assistant' }])}
        keyField={<input aria-label="Key expression" />}
        caption={SECTION_COPY.caption}
        targetPlaceholder={SECTION_COPY.targetPlaceholder}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Key expression' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Subject key')).toBeNull();
    expect(screen.getByLabelText('Subject kind')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Target' })).toBeInTheDocument();
  });
});

describe('SubjectSection — the targets read', () => {
  function renderWith(targets: SubjectTargetsRead) {
    return render(
      <SubjectSection
        open
        onToggle={vi.fn()}
        target=""
        onTargetChange={vi.fn()}
        kind=""
        onKindChange={vi.fn()}
        subjectKey=""
        onKeyChange={vi.fn()}
        error={null}
        targets={targets}
        {...SECTION_COPY}
      />,
    );
  }

  it('holds the Target select while the targets load', () => {
    renderWith({ ...listedTargets([]), data: undefined, isPending: true });
    const select = screen.getByRole('combobox', { name: 'Target' });
    expect(select).toBeDisabled();
    expect(select).toHaveTextContent('Loading targets…');
  });

  it("says a failed opening read with the server's text, and reads it again on Retry", async () => {
    const user = userEvent.setup({ delay: null });
    const refetch = vi.fn(() => Promise.resolve());
    renderWith({
      data: undefined,
      isPending: false,
      isLoadingError: true,
      error: new Error('routes are unreadable'),
      refetch,
    });
    expect(screen.getByText('routes are unreadable')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Target' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('says there are no targets when the read lists none', () => {
    renderWith(listedTargets([]));
    expect(screen.getByText('No conversation targets exist yet.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Target' })).toBeNull();
  });
});
