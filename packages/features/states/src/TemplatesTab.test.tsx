/**
 * The Templates tab: the attachments table, read from the attachments read, and the
 * state-template catalog render; Attach template opens a form over the template's parameter
 * schema and PUTs the attachment; Detach confirms and removes it, its confirm listing what
 * still uses the attachment; a 501 shows FeatureDisabled.
 */
import { ApiError, apiRoutes, type StateDetached, type StateDetail } from '@tai42/api-client';
import {
  failureWithRoll,
  pressHeld,
  refocusWindow,
  reportHeading,
  ROLL_FAILURE_HEADING,
  unheldLineEnds,
} from '@tai42/test-support';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { stateTemplatesKey } from './keys';
import {
  badProgram,
  migrationFailed,
  narrows,
  NARROWS_MESSAGE,
  PROGRAM_MESSAGE,
} from './migration-refusals-fixtures';
import { seedSchemaViews } from './schema-views-fixtures';
import { TemplatesTab } from './TemplatesTab';
import {
  clickWhenInteractable,
  expectCancelHeld,
  expectInScrollRegion,
  fullProjection,
  grantedProjection,
  heldWrite,
  lastFileInput,
  renderWithFullAccess,
  type StubApiClient,
  unsharedOwnership,
} from './test-utils';

function detail(attachments: unknown[] = []): StateDetail {
  return {
    ...unsharedOwnership,
    name: 'profile',
    description: '',
    schema: { type: 'object', properties: { notes: { type: 'object' } } },
    subject_kinds: ['person'],
    default_subject_kind: 'person',
    retention_days: null,
    attachments,
    effective_schema: { type: 'object', properties: { notes: { type: 'object' } } },
    regimes: [],
  } as unknown as StateDetail;
}

function templateDoc(over: Record<string, unknown> = {}) {
  return {
    kind: 'state-template',
    name: 'notes',
    description: 'A notes fragment',
    parameters: {},
    schema: { type: 'object' },
    regimes: [],
    declarations: null,
    trace: {},
    attached_to_own: 0,
    attached_to_others: 0,
    delete_refusal: null,
    shipped_default: false,
    ...unsharedOwnership,
    ...over,
  };
}

function client(over: Partial<StubApiClient> = {}): StubApiClient {
  return {
    listStateTemplates: vi.fn().mockResolvedValue([templateDoc()]),
    getStateTemplate: vi.fn().mockResolvedValue({ document: templateDoc(), jq: null }),
    checkStateAttach: vi
      .fn()
      .mockResolvedValue({ state: 'profile', template: 'notes', admitted: true }),
    ...over,
  };
}

/** What an attachment's row carries of its template. */
function attachedTemplate(over: Record<string, unknown> = {}) {
  return {
    owner: 'u-test',
    enabled: true,
    description: 'A notes fragment',
    reads: 'programs',
    programs: [],
    declarations_schema: null,
    close_input_schema: null,
    ...over,
  };
}

/** Renders the tab, the attachments read answering its state's attachments unless given. */
function renderTab(
  ui: ReactElement<{ readonly state: StateDetail }>,
  options: Parameters<typeof renderWithFullAccess>[1],
) {
  const rows = ui.props.state.attachments.map((row) => ({ attached: attachedTemplate(), ...row }));
  return renderWithFullAccess(ui, {
    ...options,
    client: { listStateAttachments: vi.fn().mockResolvedValue(rows), ...options.client },
  });
}

describe('TemplatesTab', () => {
  it('renders the attachments table and the template catalog', async () => {
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: ['notes'], parameters: {}, declarations: {} }])}
      />,
      { client: client() },
    );
    expect(await screen.findByText('Attachments')).toBeInTheDocument();
    // The attachment's template and its path.
    expect(await screen.findAllByRole('cell', { name: 'notes' })).toHaveLength(2);
    expect(screen.getByText('State templates')).toBeInTheDocument();
  });

  it("keeps the catalog over a failed re-read, said on the attach dialog's line too", async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateTemplates: vi
          .fn()
          .mockResolvedValueOnce([templateDoc()])
          .mockRejectedValue(new ApiError('catalog down', 502)),
      }),
    });
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    refocusWindow();
    expect(
      await within(dialog).findByText(
        "Could not refresh attach template to 'profile': catalog down",
      ),
    ).toBeInTheDocument();
  });

  it('the attachment action icons keep their accessible names', async () => {
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: ['notes'], parameters: {}, declarations: {} }])}
      />,
      { client: client() },
    );
    // The actions are icon-only buttons; their accessible name comes from `aria-label`,
    // so a screen reader (and every by-name query) still finds them.
    expect(await screen.findByRole('button', { name: 'Edit declarations' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Detach' })).toBeInTheDocument();
  });

  it.each([
    ['Attachments', 'Path'],
    ['State templates', 'Shipped'],
  ])('scrolls the %s table in its own named region', async (name, column) => {
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: ['notes'], parameters: {}, declarations: {} }])}
      />,
      { client: client() },
    );
    const header = await screen.findByRole('columnheader', { name: column });
    expectInScrollRegion(header.closest('table') as HTMLElement, name);
  });

  it('Attach template PUTs the chosen template at its path', async () => {
    const user = userEvent.setup({ delay: null });
    const attachStateTemplate = vi.fn().mockResolvedValue({
      template: 'notes',
      path: ['notes'],
      parameters: {},
      declarations: {},
    });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ attachStateTemplate }),
    });
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    // Pick the template (options are labelled `name — description`).
    await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
    await user.click(await screen.findByRole('option', { name: 'notes — A notes fragment' }));
    await user.click(within(dialog).getByLabelText('Attachment path'));
    await user.click(await screen.findByRole('option', { name: 'notes' }));
    await user.click(within(dialog).getByRole('button', { name: 'Attach' }));
    await waitFor(() => {
      expect(attachStateTemplate).toHaveBeenCalledWith('profile', 'notes', {
        path: ['notes'],
        parameters: {},
        declarations: {},
      });
    });
  });

  it('Attach template shows a refused attach in the dialog, which stays open', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        attachStateTemplate: vi.fn().mockRejectedValue(new ApiError('state store is down', 503)),
      }),
    });
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
    await user.click(await screen.findByRole('option', { name: 'notes — A notes fragment' }));
    await user.click(within(dialog).getByRole('button', { name: 'Attach' }));
    expect(await within(dialog).findByText('state store is down')).toBeInTheDocument();
  });

  it('Attach template shows why a template whose parameters admit no finite value cannot be chosen', async () => {
    const user = userEvent.setup({ delay: null });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const loop = {
      r: {
        schema: {
          $defs: {
            R: { type: 'object', properties: { c: { $ref: '#/$defs/R' } }, required: ['c'] },
          },
          $ref: '#/$defs/R',
        },
      },
    };
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateTemplates: vi.fn().mockResolvedValue([templateDoc({ parameters: loop })]),
      }),
    });
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
    await user.click(await screen.findByRole('option', { name: 'notes — A notes fragment' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      "Template 'notes' cannot be attached: SchemaForm: the schema admits no finite value",
    );
    // The choice is refused, so nothing can be attached with it.
    expect(within(dialog).getByRole('button', { name: 'Attach' })).toBeDisabled();
    expect(logged).toHaveBeenCalledWith("Template 'notes' cannot be attached", expect.any(Error));
    logged.mockRestore();
  });

  it('Attach template lets a seeding error other than no finite value propagate', async () => {
    const user = userEvent.setup({ delay: null });
    // The required `r` points at a definition its schema lacks: seeding the
    // parameters resolves it and throws.
    const broken = { r: { schema: { $ref: '#/$defs/Missing' } } };
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateTemplates: vi.fn().mockResolvedValue([templateDoc({ parameters: broken })]),
      }),
    });
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
    const option = await screen.findByRole('option', { name: 'notes — A notes fragment' });
    const uncaught: unknown[] = [];
    const onError = (event: ErrorEvent): void => {
      event.preventDefault();
      uncaught.push(event.error);
    };
    window.addEventListener('error', onError);
    try {
      await user.click(option);
    } finally {
      window.removeEventListener('error', onError);
    }
    expect(uncaught).toEqual([
      new Error('SchemaForm: unresolvable $ref "#/properties/r/$defs/Missing"'),
    ]);
    // The throw leaves the option list open, so the dialog behind it is aria-hidden.
    expect(within(dialog).queryByRole('alert', { hidden: true })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Attach', hidden: true })).toBeDisabled();
  });

  it('Detach confirms and removes the attachment', async () => {
    const user = userEvent.setup({ delay: null });
    const detachStateTemplate = vi.fn().mockResolvedValue({
      detached: true,
      state: 'profile',
      template: 'notes',
      version: 2,
      migrated: null,
    });
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: [], parameters: {}, declarations: {} }])}
      />,
      { client: client({ detachStateTemplate }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Detach' }));
    await clickWhenInteractable(
      user,
      await screen.findByRole('button', { name: 'Detach', hidden: false }),
    );
    await waitFor(() => {
      expect(detachStateTemplate).toHaveBeenCalledWith('profile', 'notes', undefined);
    });
  });

  it('holds Cancel while a detach runs', async () => {
    const user = userEvent.setup({ delay: null });
    const held = heldWrite();
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: [], parameters: {}, declarations: {} }])}
      />,
      { client: client({ detachStateTemplate: held.write }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Detach' }));
    await expectCancelHeld(user, 'Detach', held);
  });

  it('a detach vetoed by a live binding shows the platform refusal verbatim and keeps the row', async () => {
    const user = userEvent.setup({ delay: null });
    const veto =
      "template 'notes' on state 'profile' cannot be detached — referenced by: preset 'welcome' version 1; hook 'greeter'";
    const detachStateTemplate = vi.fn().mockRejectedValue(new ApiError(veto, 409));
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: [], parameters: {}, declarations: {} }])}
      />,
      { client: client({ detachStateTemplate }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Detach' }));
    const confirm = await screen.findByRole('button', { name: 'Detach', hidden: false });
    await clickWhenInteractable(user, confirm);
    await waitFor(() => {
      expect(detachStateTemplate).toHaveBeenCalledWith('profile', 'notes', undefined);
    });
    // The platform message is rendered verbatim (never a generic "Request failed"),
    const alert = await screen.findByText(veto);
    expect(alert).toBeVisible();
    // the confirm dialog stays open with the attachment still present (row not removed),
    expect(
      screen.getByRole('heading', { name: "Detach 'notes' from 'profile'?" }),
    ).toBeInTheDocument();
    // and the Detach button re-enables so the operator can retry after fixing the binding.
    expect(screen.getByRole('button', { name: 'Detach', hidden: false })).toBeEnabled();
  });

  it('a 501 shows FeatureDisabled', async () => {
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateTemplates: vi.fn().mockRejectedValue(new ApiError('no store', 501)),
      }),
    });
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
  });

  it("says a store gone OFF on a catalog re-read by its own state, never on the screen's line", async () => {
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateTemplates: vi
          .fn()
          .mockResolvedValueOnce([templateDoc()])
          .mockRejectedValue(new ApiError('no store', 501)),
      }),
    });
    await screen.findAllByRole('button', { name: 'Attach template' });
    refocusWindow();
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
  });

  it('says a failed opening catalog read in the attach dialog, and reads it again on Retry', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateTemplates: vi
          .fn()
          .mockRejectedValueOnce(new ApiError('catalog down', 502))
          .mockResolvedValue([templateDoc()]),
      }),
    });
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('catalog down')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: 'Template' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(within(dialog).getByRole('combobox', { name: 'Template' })).toBeEnabled();
    });
  });

  it('says a failed opening attachments read in the table, and reads it again on Retry', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateAttachments: vi
          .fn()
          .mockRejectedValueOnce(new ApiError('attachments down', 502))
          .mockResolvedValue([]),
      }),
    });
    expect(await screen.findByText('attachments down')).toBeInTheDocument();
    expect(screen.queryByText('No templates attached')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No templates attached')).toBeInTheDocument();
  });

  it('draws and edits an attachment whose template the catalog does not list', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([
          {
            template: 'notes',
            path: [],
            parameters: {},
            declarations: {},
            attached: attachedTemplate({
              declarations_schema: { type: 'object', properties: { tag: { type: 'string' } } },
            }),
          },
        ])}
      />,
      { client: client({ listStateTemplates: vi.fn().mockResolvedValue([]) }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Edit declarations' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('textbox', { name: 'tag' })).toBeInTheDocument();
  });

  it('draws an attachment whose template is gone with every act, its edit refused in words', async () => {
    const user = userEvent.setup({ delay: null });
    const gone = 'state template notes does not exist (deleted)';
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([
          { template: 'notes', path: [], parameters: {}, declarations: {}, attached: null },
        ])}
      />,
      {
        client: client({
          listStateTemplates: vi.fn().mockResolvedValue([]),
          patchStateAttachment: vi.fn().mockRejectedValue(new ApiError(gone, 404)),
        }),
      },
    );
    expect(await screen.findByRole('cell', { name: 'notes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Detach' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit declarations' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('This template no longer exists.')).toBeInTheDocument();
    await clickWhenInteractable(user, dialog.getByRole('button', { name: 'Save changes' }));
    expect(await dialog.findByText(gone)).toBeInTheDocument();
  });

  it('Edit declarations saves the attachment when the template declares none', async () => {
    const user = userEvent.setup({ delay: null });
    const patchStateAttachment = vi.fn().mockResolvedValue({
      template: 'notes',
      path: [],
      parameters: {},
      declarations: {},
    });
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: [], parameters: {}, declarations: {} }])}
      />,
      { client: client({ patchStateAttachment }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Edit declarations' }));
    expect(await screen.findByText('This template declares nothing.')).toBeInTheDocument();
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(patchStateAttachment).toHaveBeenCalledWith('profile', 'notes', { declarations: {} });
    });
  });

  it('Edit declarations shows a refused save in the dialog, which stays open', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: [], parameters: {}, declarations: {} }])}
      />,
      {
        client: client({
          patchStateAttachment: vi.fn().mockRejectedValue(new ApiError('state store is down', 503)),
        }),
      },
    );
    await user.click(await screen.findByRole('button', { name: 'Edit declarations' }));
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(
      user,
      await within(dialog).findByRole('button', { name: 'Save changes' }),
    );
    expect(await within(dialog).findByText('state store is down')).toBeInTheDocument();
  });

  it('deletes a detached template behind a confirm', async () => {
    const user = userEvent.setup({ delay: null });
    const deleteStateTemplate = vi.fn().mockResolvedValue({ name: 'notes', deleted: true });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ deleteStateTemplate }),
    });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(
      user,
      within(dialog).getByRole('button', { name: 'Delete template' }),
    );
    await waitFor(() => {
      expect(deleteStateTemplate).toHaveBeenCalledWith('notes');
    });
  });

  it('opens a delete confirm with no refusal of an earlier one', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateTemplates: vi
          .fn()
          .mockResolvedValue([templateDoc(), templateDoc({ name: 'other' })]),
        deleteStateTemplate: vi.fn().mockRejectedValue(new ApiError('still attached', 409)),
      }),
    });
    const [first, second] = await screen.findAllByRole('button', { name: 'Delete' });
    if (first === undefined || second === undefined) throw new Error('no Delete buttons');
    await user.click(first);
    const refused = within(await screen.findByRole('dialog'));
    await clickWhenInteractable(user, refused.getByRole('button', { name: 'Delete template' }));
    expect(await refused.findByText('still attached')).toBeInTheDocument();
    await clickWhenInteractable(user, refused.getByRole('button', { name: 'Cancel' }));
    await clickWhenInteractable(user, second);
    expect(await screen.findByRole('dialog', { name: 'Delete other?' })).toBeVisible();
    expect(screen.queryByText('still attached')).toBeNull();
  });

  it('holds Cancel while the delete of a template runs', async () => {
    const user = userEvent.setup({ delay: null });
    const held = heldWrite();
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ deleteStateTemplate: held.write }),
    });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await expectCancelHeld(user, 'Delete template', held);
  });

  it('Upload template PUTs the parsed document', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi.fn().mockResolvedValue(templateDoc());
    const { container } = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ putStateTemplate }),
    });
    await screen.findByText('State templates');
    const templateInput = lastFileInput(container);
    const file = new File(
      [JSON.stringify({ kind: 'state-template', name: 'notes', schema: {} })],
      'notes.json',
      {
        type: 'application/json',
      },
    );
    await user.upload(templateInput, file);
    await waitFor(() => {
      expect(putStateTemplate).toHaveBeenCalled();
    });
    expect(putStateTemplate.mock.calls[0]?.[0]).toBe('notes');
  });

  it('Upload template is a keyboard-reachable button that says it takes a .jq file too', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client(),
    });
    const button = await screen.findByRole('button', { name: 'Upload template' });
    expect(button).toHaveAccessibleDescription(
      'Upload takes a .json template document; select its .jq file with it to upload both.',
    );
    button.blur();
    for (let i = 0; i < 40 && document.activeElement !== button; i += 1) await user.tab();
    expect(button).toHaveFocus();
  });

  it('Upload template PUTs the document and the .jq file selected with it', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi.fn().mockResolvedValue(templateDoc());
    const { container } = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ putStateTemplate }),
    });
    await screen.findByText('State templates');
    const document = { kind: 'state-template', name: 'notes', schema: {} };
    await user.upload(lastFileInput(container), [
      new File([JSON.stringify(document)], 'notes.json', { type: 'application/json' }),
      new File(['def notes_count: length;\n'], 'notes.jq'),
    ]);
    await waitFor(() => {
      expect(putStateTemplate).toHaveBeenCalledWith(
        'notes',
        { document, jq: 'def notes_count: length;\n' },
        false,
      );
    });
  });

  it('a clash with a template that has a jq file keeps that file on Replace', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('template_exists', 409))
      .mockResolvedValueOnce(templateDoc());
    const getStateTemplate = vi
      .fn()
      .mockResolvedValue({ document: templateDoc(), jq: 'def kept: 1;\n' });
    const { container } = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ putStateTemplate, getStateTemplate }),
    });
    await screen.findByText('State templates');
    const document = { name: 'notes', schema: {} };
    await user.upload(
      lastFileInput(container),
      new File([JSON.stringify(document)], 'notes.json', { type: 'application/json' }),
    );
    expect(await screen.findByText('Its jq file is kept.')).toBeInTheDocument();
    await clickWhenInteractable(
      user,
      await screen.findByRole('button', { name: 'Replace template' }),
    );
    await waitFor(() => {
      expect(putStateTemplate).toHaveBeenLastCalledWith(
        'notes',
        { document, jq: 'def kept: 1;\n' },
        true,
      );
    });
  });

  it('a clash whose stored template cannot be read is a loud alert, with no confirm', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi.fn().mockRejectedValueOnce(new ApiError('template_exists', 409));
    const getStateTemplate = vi.fn().mockRejectedValue(new Error('store offline'));
    const { container } = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ putStateTemplate, getStateTemplate }),
    });
    await screen.findByText('State templates');
    await user.upload(
      lastFileInput(container),
      new File([JSON.stringify({ name: 'notes', schema: {} })], 'notes.json', {
        type: 'application/json',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Could not read the stored template 'notes': store offline",
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a bad template upload surfaces a loud alert', async () => {
    const user = userEvent.setup({ delay: null });
    const { container } = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client(),
    });
    await screen.findByText('State templates');
    const templateInput = lastFileInput(container);
    await user.upload(templateInput, new File(['[]'], 'notes.json', { type: 'application/json' }));
    expect(await screen.findByText('This file must be a JSON object.')).toBeInTheDocument();
  });

  it('the attach form renders the template parameter schema', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateTemplates: vi.fn().mockResolvedValue([
          templateDoc({
            parameters: { limit: { schema: { type: 'number' }, default: 7 } },
          }),
        ]),
      }),
    });
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
    await user.click(await screen.findByRole('option', { name: 'notes — A notes fragment' }));
    await user.click(
      await within(dialog).findByRole('checkbox', { name: "Use the template's default" }),
    );
    expect(within(dialog).getByRole('spinbutton', { name: 'limit' })).toHaveValue(7);
  });

  it('a template upload that clashes prompts Replace and retries with replace=true', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('template_exists', 409))
      .mockResolvedValueOnce(templateDoc());
    const { container } = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ putStateTemplate }),
    });
    await screen.findByText('State templates');
    const file = new File([JSON.stringify({ name: 'notes', schema: {} })], 'notes.json', {
      type: 'application/json',
    });
    await user.upload(lastFileInput(container), file);
    // The 409 opens the Replace confirm; a confirm retries with replace=true.
    await clickWhenInteractable(
      user,
      await screen.findByRole('button', { name: 'Replace template' }),
    );
    await waitFor(() => {
      expect(putStateTemplate).toHaveBeenCalledTimes(2);
    });
    expect(putStateTemplate.mock.calls[0]?.[2]).toBe(false);
    expect(putStateTemplate.mock.calls[1]?.[2]).toBe(true);
  });

  it('a template upload clash cancelled fires no second PUT', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi.fn().mockRejectedValueOnce(new ApiError('template_exists', 409));
    const { container } = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ putStateTemplate }),
    });
    await screen.findByText('State templates');
    const file = new File([JSON.stringify({ name: 'notes', schema: {} })], 'notes.json', {
      type: 'application/json',
    });
    await user.upload(lastFileInput(container), file);
    await clickWhenInteractable(user, await screen.findByRole('button', { name: 'Keep existing' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(putStateTemplate).toHaveBeenCalledTimes(1);
  });

  it('a failed template replace renders its error in the dialog', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('template_exists', 409))
      .mockRejectedValueOnce(new Error('replace denied'));
    const { container } = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ putStateTemplate }),
    });
    await screen.findByText('State templates');
    const file = new File([JSON.stringify({ name: 'notes', schema: {} })], 'notes.json', {
      type: 'application/json',
    });
    await user.upload(lastFileInput(container), file);
    await clickWhenInteractable(
      user,
      await screen.findByRole('button', { name: 'Replace template' }),
    );
    expect(await screen.findByText('replace denied')).toBeInTheDocument();
  });

  it('names the replace in the report a failed reply carries', async () => {
    const user = userEvent.setup({ delay: null });
    const putStateTemplate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('template_exists', 409))
      .mockRejectedValueOnce(failureWithRoll());
    const { container } = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ putStateTemplate }),
    });
    await screen.findByText('State templates');
    const file = new File([JSON.stringify({ name: 'notes', schema: {} })], 'notes.json', {
      type: 'application/json',
    });
    await user.upload(lastFileInput(container), file);
    await clickWhenInteractable(
      user,
      await screen.findByRole('button', { name: 'Replace template' }),
    );
    expect(
      await screen.findByText(reportHeading(`${ROLL_FAILURE_HEADING} — replace template`)),
    ).toBeVisible();
  });

  it('the attach form renders the template declaration schema up front', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({
        listStateTemplates: vi.fn().mockResolvedValue([
          templateDoc({
            declarations: { schema: { type: 'object', properties: { tag: { type: 'string' } } } },
          }),
        ]),
      }),
    });
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
    await user.click(await screen.findByRole('option', { name: 'notes — A notes fragment' }));
    // The Declarations group renders the template's declaration schema field.
    expect(await within(dialog).findByText('tag')).toBeInTheDocument();
  });

  it('invalidates the template catalog after an attach (the attached counts change)', async () => {
    const user = userEvent.setup({ delay: null });
    const attachStateTemplate = vi.fn().mockResolvedValue({
      template: 'notes',
      path: ['notes'],
      parameters: {},
      declarations: {},
    });
    const { queryClient } = renderTab(
      <TemplatesTab writeEnds={unheldLineEnds} state={detail()} />,
      {
        client: client({ attachStateTemplate }),
      },
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
    await user.click(await screen.findByRole('option', { name: 'notes — A notes fragment' }));
    await user.click(within(dialog).getByLabelText('Attachment path'));
    await user.click(await screen.findByRole('option', { name: 'notes' }));
    await user.click(within(dialog).getByRole('button', { name: 'Attach' }));
    // The catalog's server-derived count changes on attach, so its query is refetched.
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: stateTemplatesKey });
    });
  });

  it('invalidates the template catalog after a detach (the attached counts change)', async () => {
    const user = userEvent.setup({ delay: null });
    const detachStateTemplate = vi.fn().mockResolvedValue({ name: 'notes', deleted: true });
    const { queryClient } = renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: [], parameters: {}, declarations: {} }])}
      />,
      { client: client({ detachStateTemplate }) },
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await user.click(await screen.findByRole('button', { name: 'Detach' }));
    await clickWhenInteractable(
      user,
      await screen.findByRole('button', { name: 'Detach', hidden: false }),
    );
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: stateTemplatesKey });
    });
  });

  it('the attachments empty state action opens the attach dialog', async () => {
    const user = userEvent.setup({ delay: null });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client(),
    });
    await screen.findByText('No templates attached');
    const buttons = screen.getAllByRole('button', { name: 'Attach template' });
    const emptyAction = buttons[1];
    if (emptyAction === undefined) throw new Error('no empty-state Attach template button');
    await user.click(emptyAction);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});

describe('TemplatesTab detach holder preview', () => {
  const attached = (): StateDetail =>
    detail([{ template: 'notes', path: [], parameters: {}, declarations: {} }]);
  const presetHolder = {
    kind: 'preset',
    tag: 'presets',
    name: 'welcome',
    locator: { version: 1 },
    summary: "preset 'welcome' version 1",
  };

  it('lists what still uses the attachment and holds Detach', async () => {
    const user = userEvent.setup({ delay: null });
    const getStateTemplateReferees = vi.fn().mockResolvedValue({ holders: [presetHolder] });
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={attached()} />, {
      client: client({ getStateTemplateReferees }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Detach' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText('Still used by — change these bindings first:'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: "preset 'welcome' version 1" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Detach' })).toBeDisabled();
    expect(getStateTemplateReferees).toHaveBeenCalledWith('profile', 'notes', expect.anything());
  });

  it('says the check is outside the access and leaves Detach enabled without the grant', async () => {
    const user = userEvent.setup({ delay: null });
    const getStateTemplateReferees = vi.fn();
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={attached()} />, {
      client: client({ getStateTemplateReferees }),
      projection: fullProjection({
        admin: false,
        routes: [
          {
            path: apiRoutes.delete_api_states_name_attachments_template.path,
            methods: ['DELETE'],
          },
        ],
      }),
    });
    await user.click(await screen.findByRole('button', { name: 'Detach' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(
        'Checking what still uses this is outside your access — it needs read access to states.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Detach' })).toBeEnabled();
    expect(getStateTemplateReferees).not.toHaveBeenCalled();
  });

  it("says a failed re-read of the holders on the confirm's line, naming the holders", async () => {
    const user = userEvent.setup({ delay: null });
    const getStateTemplateReferees = vi
      .fn()
      .mockResolvedValueOnce({ holders: [presetHolder] })
      .mockRejectedValue(new Error('holders down'));
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={attached()} />, {
      client: client({ getStateTemplateReferees }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Detach' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByRole('link', { name: "preset 'welcome' version 1" }),
    ).toBeInTheDocument();
    refocusWindow();

    expect(
      await within(dialog).findByText("Could not refresh the holders of 'notes': holders down"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: "preset 'welcome' version 1" }),
    ).toBeInTheDocument();
  });

  it('a refusal naming holders shows its first line and lists them', async () => {
    const user = userEvent.setup({ delay: null });
    const message =
      "template 'notes' on state 'profile' cannot be detached — held by:\n  preset 'welcome' version 1";
    const detachStateTemplate = vi.fn().mockRejectedValue(
      new ApiError(message, 409, undefined, undefined, {
        error: message,
        holders: [presetHolder],
      }),
    );
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={attached()} />, {
      client: client({
        getStateTemplateReferees: vi.fn().mockResolvedValue({ holders: [] }),
        detachStateTemplate,
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Detach' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Detach' });
    await clickWhenInteractable(user, confirm);

    expect(
      await within(dialog).findByText(
        "template 'notes' on state 'profile' cannot be detached — held by:",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: "preset 'welcome' version 1" }),
    ).toBeInTheDocument();
    await pressHeld(confirm);
    expect(detachStateTemplate).toHaveBeenCalledTimes(1);
  });
});

describe('TemplatesTab migration program', () => {
  const user = userEvent.setup({ delay: null });
  const answer = { state: 'profile', template: 'notes', version: 3, migrated: 2 };

  /** Opens the detach confirm of the one attachment. */
  async function openDetach(detachStateTemplate: StubApiClient['detachStateTemplate']) {
    const view = renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: ['notes'], parameters: {}, declarations: {} }])}
      />,
      { client: client({ detachStateTemplate }) },
    );
    await user.click(await screen.findByRole('button', { name: 'Detach' }));
    return { ...view, dialog: await screen.findByRole('dialog') };
  }

  /** Opens the attach dialog with the template and its path chosen. */
  async function openAttach(attachStateTemplate: StubApiClient['attachStateTemplate']) {
    const view = renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client({ attachStateTemplate }),
    });
    const [attachBtn] = await screen.findAllByRole('button', { name: 'Attach template' });
    if (attachBtn === undefined) throw new Error('no Attach template button');
    await user.click(attachBtn);
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
    await user.click(await screen.findByRole('option', { name: 'notes — A notes fragment' }));
    await user.click(within(dialog).getByLabelText('Attachment path'));
    await user.click(await screen.findByRole('option', { name: 'notes' }));
    return { ...view, dialog };
  }

  const doors = [
    {
      door: 'attach',
      button: 'Attach',
      open: openAttach,
      programOf: (call: unknown[]) => (call[2] as { migration?: unknown }).migration,
    },
    { door: 'detach', button: 'Detach', open: openDetach, programOf: (call: unknown[]) => call[2] },
  ] as const;

  function typeProgram(dialog: HTMLElement, program: string): void {
    fireEvent.change(within(dialog).getByLabelText('Migration program'), {
      target: { value: program },
    });
  }

  it.each(doors)(
    '$door: refused as narrowing, sent with a program, and saved',
    async ({ button, open, programOf }) => {
      const write = vi.fn().mockRejectedValueOnce(narrows()).mockResolvedValueOnce(answer);
      const { dialog, queryClient } = await open(write);
      const notRefreshed = seedSchemaViews(queryClient, 'profile');
      await clickWhenInteractable(user, within(dialog).getByRole('button', { name: button }));

      const refusal = await within(dialog).findByText(NARROWS_MESSAGE);
      const section = within(dialog).getByTestId('migration-program');
      expect(section).toHaveAttribute('open');
      expect(refusal.compareDocumentPosition(section)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(within(dialog).getAllByText(NARROWS_MESSAGE)).toHaveLength(1);
      expect(within(dialog).getByText('Migration program · none')).toHaveFocus();
      expect(programOf(write.mock.calls[0] ?? [])).toBeUndefined();

      typeProgram(dialog, 'del(.notes)');
      await clickWhenInteractable(user, within(dialog).getByRole('button', { name: button }));
      expect(
        await screen.findByText('Saved. 2 records rewritten to version 3.'),
      ).toBeInTheDocument();
      expect(programOf(write.mock.calls[1] ?? [])).toEqual({ program: 'del(.notes)' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(notRefreshed()).toEqual([]);
    },
  );

  it.each(doors)(
    '$door: a failed program names the record and stays in the field',
    async ({ button, open }) => {
      const { dialog } = await open(vi.fn().mockRejectedValue(migrationFailed()));
      await user.click(within(dialog).getByText('Migration program · none'));
      typeProgram(dialog, '.');
      await clickWhenInteractable(user, within(dialog).getByRole('button', { name: button }));
      expect(
        await within(dialog).findByText(
          'Migration failed on subject thread t-1 · agent assistant: title is required. Nothing was changed.',
        ),
      ).toBeInTheDocument();
      expect(within(dialog).queryByText('the migration failed')).not.toBeInTheDocument();
      expect(within(dialog).getByLabelText('Migration program')).toHaveValue('.');
    },
  );

  it.each(doors)(
    '$door: a program that does not compile shows once, on the field',
    async ({ button, open }) => {
      const { dialog } = await open(vi.fn().mockRejectedValue(badProgram()));
      await clickWhenInteractable(user, within(dialog).getByRole('button', { name: button }));
      const message = await within(dialog).findByText(PROGRAM_MESSAGE);
      expect(within(dialog).getByTestId('migration-program')).toContainElement(message);
      expect(within(dialog).getAllByText(PROGRAM_MESSAGE)).toHaveLength(1);
    },
  );

  it('template replace: says what it rewrote and refreshes every attached state', async () => {
    const putStateTemplate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('template_exists', 409))
      .mockRejectedValueOnce(narrows())
      .mockResolvedValueOnce(templateDoc({ version: 3, migrated: 2 }));
    const { container, queryClient } = renderTab(
      <TemplatesTab writeEnds={unheldLineEnds} state={detail()} />,
      {
        client: client({ putStateTemplate }),
      },
    );
    await screen.findByText('State templates');
    const notRefreshed = seedSchemaViews(queryClient, 'profile');
    const file = new File([JSON.stringify({ name: 'notes', schema: {} })], 'notes.json', {
      type: 'application/json',
    });
    await user.upload(lastFileInput(container), file);
    const dialog = await screen.findByRole('dialog');
    const replace = () => within(dialog).getByRole('button', { name: 'Replace template' });
    await clickWhenInteractable(user, replace());
    await within(dialog).findByText(NARROWS_MESSAGE);
    typeProgram(dialog, 'del(.draft)');
    await clickWhenInteractable(user, replace());
    expect(
      await screen.findByText('Template saved as version 3. 2 records rewritten.'),
    ).toBeInTheDocument();
    expect(putStateTemplate.mock.calls[2]?.[1]).toMatchObject({
      migration: { program: 'del(.draft)' },
    });
    expect(notRefreshed()).toEqual([]);
  });
});

describe('TemplatesTab saved line', () => {
  const SAVED = 'Saved. 2 records rewritten to version 3.';
  const user = userEvent.setup({ delay: null });

  /** Opens a door's dialog and returns its submit button. */
  async function openDoor(opener: string, submit: string): Promise<HTMLElement> {
    await clickWhenInteractable(user, screen.getByRole('button', { name: opener }));
    const dialog = await screen.findByRole('dialog');
    if (opener === 'Attach template') {
      await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
      await user.click(await screen.findByRole('option', { name: 'flags — A flags fragment' }));
    }
    return within(dialog).getByRole('button', { name: submit });
  }

  it.each([
    { door: 'attach', opener: 'Attach template', submit: 'Attach' },
    { door: 'detach', opener: 'Detach', submit: 'Detach' },
    { door: 'declarations edit', opener: 'Edit declarations', submit: 'Save changes' },
  ])('clears as a later $door starts, before its answer', async ({ opener, submit }) => {
    const started = vi.fn();
    const unanswered = (): Promise<never> => {
      started();
      return new Promise<never>(() => undefined);
    };
    const detachStateTemplate = vi
      .fn<() => Promise<StateDetached>>(unanswered)
      .mockResolvedValueOnce({
        state: 'profile',
        template: 'notes',
        detached: true,
        version: 3,
        migrated: 2,
      });
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: ['notes'], parameters: {}, declarations: {} }])}
      />,
      {
        client: client({
          listStateTemplates: vi
            .fn()
            .mockResolvedValue([
              templateDoc(),
              templateDoc({ name: 'flags', description: 'A flags fragment' }),
            ]),
          detachStateTemplate,
          attachStateTemplate: unanswered,
          patchStateAttachment: unanswered,
        }),
      },
    );
    await screen.findByRole('link', { name: 'Open template flags' });
    await clickWhenInteractable(user, await openDoor('Detach', 'Detach'));
    expect(await screen.findByText(SAVED)).toBeInTheDocument();

    await clickWhenInteractable(user, await openDoor(opener, submit));
    await waitFor(() => {
      expect(started).toHaveBeenCalledOnce();
    });
    expect(screen.queryByText(SAVED)).not.toBeInTheDocument();
  });
});

describe('TemplatesTab late answer of a cancelled dialog', () => {
  const user = userEvent.setup({ delay: null });
  const tagged = { type: 'object', properties: { tag: { type: 'string' } } };

  it('an edit answered after its Cancel keeps the edit open now, and refreshes the state', async () => {
    let land: () => void = () => undefined;
    const patchStateAttachment = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        land = () => {
          resolve({});
        };
      }),
    );
    const { queryClient } = renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail(
          ['notes', 'flags'].map((template) => ({
            template,
            path: [template],
            parameters: {},
            declarations: {},
            attached: attachedTemplate({ declarations_schema: tagged }),
          })),
        )}
      />,
      {
        client: client({
          listStateTemplates: vi
            .fn()
            .mockResolvedValue([templateDoc(), templateDoc({ name: 'flags' })]),
          patchStateAttachment,
        }),
      },
    );
    await screen.findByRole('link', { name: 'Open template flags' });
    const openEdit = async (row: number): Promise<HTMLElement> => {
      const opener = screen.getAllByRole('button', { name: 'Edit declarations' })[row];
      if (opener === undefined) throw new Error(`no attachment row ${String(row)}`);
      await clickWhenInteractable(user, opener);
      return screen.findByRole('dialog');
    };
    const first = await openEdit(0);
    await user.click(within(first).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(patchStateAttachment).toHaveBeenCalledOnce();
    });
    await user.click(within(first).getByRole('button', { name: 'Cancel' }));

    const second = await openEdit(1);
    await user.type(within(second).getByRole('textbox'), 'kept');
    const stale = seedSchemaViews(queryClient, 'profile');
    land();
    await waitFor(() => {
      expect(stale()).toEqual([]);
    });
    expect(
      screen.getByRole('dialog', { name: "Edit declarations of 'flags'" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('kept');
  });

  it('an attach answered after its Cancel keeps the attach open now, and says what it rewrote', async () => {
    let land: () => void = () => undefined;
    const attachStateTemplate = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        land = () => {
          resolve({ state: 'profile', template: 'notes', version: 3, migrated: 2 });
        };
      }),
    );
    const { queryClient } = renderTab(
      <TemplatesTab writeEnds={unheldLineEnds} state={detail()} />,
      {
        client: client({
          listStateTemplates: vi
            .fn()
            .mockResolvedValue([
              templateDoc(),
              templateDoc({ name: 'flags', description: 'A flags fragment' }),
            ]),
          attachStateTemplate,
        }),
      },
    );
    await screen.findByRole('link', { name: 'Open template flags' });
    const openAttach = async (option: string): Promise<HTMLElement> => {
      const [opener] = screen.getAllByRole('button', { name: 'Attach template' });
      if (opener === undefined) throw new Error('no Attach template button');
      await clickWhenInteractable(user, opener);
      const dialog = await screen.findByRole('dialog');
      await clickWhenInteractable(user, within(dialog).getByLabelText('Template'));
      await user.click(await screen.findByRole('option', { name: option }));
      return dialog;
    };
    const first = await openAttach('notes — A notes fragment');
    await user.click(within(first).getByRole('button', { name: 'Attach' }));
    await waitFor(() => {
      expect(attachStateTemplate).toHaveBeenCalledOnce();
    });
    await user.click(within(first).getByRole('button', { name: 'Cancel' }));

    await openAttach('flags — A flags fragment');
    const stale = seedSchemaViews(queryClient, 'profile');
    land();
    expect(await screen.findByText('Saved. 2 records rewritten to version 3.')).toBeInTheDocument();
    await waitFor(() => {
      expect(stale()).toEqual([]);
    });
    expect(within(screen.getByRole('dialog')).getByLabelText('Template')).toHaveTextContent(
      'flags — A flags fragment',
    );
  });
});

describe('TemplatesTab access', () => {
  const controls = [
    'Attach template',
    'Edit declarations',
    'Detach',
    'Upload template',
    'Delete',
  ] as const;
  const ATTACH_NOTE = 'Attaching a template is outside your access.';
  const UPLOAD_NOTE = 'Uploading a template is outside your access.';

  it.each([
    ['Attach template', apiRoutes.put_api_states_name_attachments_template, [UPLOAD_NOTE]],
    [
      'Edit declarations',
      apiRoutes.patch_api_states_name_attachments_template,
      [ATTACH_NOTE, UPLOAD_NOTE],
    ],
    ['Detach', apiRoutes.delete_api_states_name_attachments_template, [ATTACH_NOTE, UPLOAD_NOTE]],
    ['Upload template', apiRoutes.put_api_state_templates_name, [ATTACH_NOTE]],
    ['Delete', apiRoutes.delete_api_state_templates_name, [ATTACH_NOTE, UPLOAD_NOTE]],
  ] as const)('draws only %s for a caller granted only its route', async (name, route, notes) => {
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={detail([{ template: 'notes', path: ['notes'], parameters: {}, declarations: {} }])}
      />,
      { client: client(), projection: grantedProjection(route) },
    );
    expect(await screen.findByRole('button', { name })).toBeInTheDocument();
    for (const other of controls.filter((control) => control !== name)) {
      expect(screen.queryByRole('button', { name: other })).not.toBeInTheDocument();
    }
    for (const note of [ATTACH_NOTE, UPLOAD_NOTE]) {
      expect(screen.queryAllByText(note)).toHaveLength(
        (notes as readonly string[]).includes(note) ? 1 : 0,
      );
    }
  });

  it('draws no act on the attachments of a state another owns, whatever the role', async () => {
    const attachment = { template: 'notes', path: ['notes'], parameters: {}, declarations: {} };
    renderTab(
      <TemplatesTab
        writeEnds={unheldLineEnds}
        state={{ ...detail([attachment]), owner: 'u-other', owner_display_name: 'Bob' }}
      />,
      { client: client() },
    );
    const path = await screen.findByRole('columnheader', { name: 'Path' });
    const table = within(path.closest('table') as HTMLElement);
    for (const name of ['Attach template', 'Edit declarations', 'Detach']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(table.queryByRole('columnheader', { name: 'Actions' })).toBeNull();
    expect(screen.getByText(ATTACH_NOTE)).toBeInTheDocument();
  });

  const ATTACH_INVITATION =
    'Attach a template to add its structure, template jq and declarations to this state.';
  const UPLOAD_INVITATION =
    'Upload a template document to give states a declared structure, template jq and declarations.';

  it.each([
    ['attach', apiRoutes.put_api_states_name_attachments_template, ATTACH_INVITATION],
    ['upload', apiRoutes.put_api_state_templates_name, UPLOAD_INVITATION],
  ] as const)(
    'empty tables invite a caller who may only %s to that alone',
    async (_act, route, invitation) => {
      renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
        client: client({ listStateTemplates: vi.fn().mockResolvedValue([]) }),
        projection: grantedProjection(route),
      });
      expect(await screen.findByText(invitation)).toBeInTheDocument();
      expect(await screen.findByText('No templates yet')).toBeInTheDocument();
      expect(screen.getByText('No templates attached')).toBeInTheDocument();
      for (const other of [ATTACH_INVITATION, UPLOAD_INVITATION].filter(
        (text) => text !== invitation,
      )) {
        expect(screen.queryByText(other)).not.toBeInTheDocument();
      }
    },
  );

  it('a state with no attachments offers no attach without the grant', async () => {
    renderTab(<TemplatesTab writeEnds={unheldLineEnds} state={detail()} />, {
      client: client(),
      projection: grantedProjection(apiRoutes.put_api_state_templates_name),
    });
    expect(await screen.findByRole('button', { name: 'Upload template' })).toBeInTheDocument();
    expect(await screen.findByText('No templates attached')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Attach template' })).not.toBeInTheDocument();
  });
});
