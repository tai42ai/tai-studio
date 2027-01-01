/**
 * The template catalog: whose each template is and whom it is shared with, how many states use
 * it, the shipped badge, and the delete — on the reader's own templates where their access
 * reaches it, held with the platform's reason while a state holds the template.
 */
import { ApiError, apiRoutes, type StateTemplateListItem } from '@tai42/api-client';
import { settleReads, unheldLineEnds } from '@tai42/test-support';
import { useQuery } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { stateTemplatesKey } from './keys';
import { TemplateCatalog } from './TemplateCatalog';
import {
  clickWhenInteractable,
  fullProjection,
  grantedProjection,
  renderWithFullAccess,
  sharedByAnother,
  type StubApiClient,
  unsharedOwnership,
} from './test-utils';

function template(over: Partial<StateTemplateListItem> = {}): StateTemplateListItem {
  return {
    kind: 'state-template',
    name: 'notes',
    description: 'A notes fragment',
    parameters: {},
    schema: { type: 'object' },
    regimes: [],
    reads: 'free',
    declarations: null,
    trace: { enabled: false },
    template_jq: null,
    reconcile: null,
    attached_to_own: 0,
    attached_to_others: 0,
    delete_refusal: null,
    shipped_default: false,
    ...unsharedOwnership,
    ...over,
  };
}

/** The catalog over a read already answered with `templates`. */
function AnsweredCatalog({
  templates,
}: {
  readonly templates: StateTemplateListItem[];
}): ReactNode {
  const query = useQuery({
    queryKey: stateTemplatesKey,
    queryFn: () => Promise.resolve(templates),
    initialData: templates,
    staleTime: Infinity,
  });
  return <TemplateCatalog query={query} writeEnds={unheldLineEnds} />;
}

function renderCatalog(
  templates: StateTemplateListItem[],
  {
    client = {},
    projection = fullProjection(),
  }: { client?: StubApiClient; projection?: ReturnType<typeof fullProjection> } = {},
): void {
  renderWithFullAccess(<AnsweredCatalog templates={templates} />, { client, projection });
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByRole('link', { name: `Open template ${name}` }).closest('tr');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
}

/** The text of `name`'s cells under `columns`. */
function cells(name: string, ...columns: string[]): (string | null | undefined)[] {
  const heads = screen.getAllByRole('columnheader').map((head) => head.textContent);
  const row = within(rowOf(name)).getAllByRole('cell');
  return columns.map((column) => row[heads.indexOf(column)]?.textContent);
}

const canDelete = grantedProjection(apiRoutes.delete_api_state_templates_name);

describe('TemplateCatalog', () => {
  it('says whose each template is, whom it is shared with, and how many states use it', async () => {
    renderCatalog([
      template({ attached_to_own: 1, attached_to_others: 2 }),
      template({ name: 'flags', ...sharedByAnother, enabled: false, attached_to_others: 1 }),
    ]);
    await waitFor(() => {
      expect(cells('notes', 'Owner', 'Visibility', 'Used by')).toEqual([
        'You',
        'Private',
        "1 of your states, 2 of others'",
      ]);
    });
    expect(cells('flags', 'Owner', 'Visibility', 'Used by')).toEqual([
      'Bob',
      'Shared with 1Disabled',
      "0 of your states, 1 of others'",
    ]);
  });

  it('badges a shipped default and dashes the rest', () => {
    renderCatalog([template({ name: 'seeded', shipped_default: true }), template()]);
    expect(cells('seeded', 'Shipped')).toEqual(['shipped default']);
    expect(cells('notes', 'Shipped')).toEqual(['—']);
  });

  it('holds the delete of a template a state holds, and says why', async () => {
    const refusal =
      'state template notes is attached on your state(s) log and on 2 state(s) of others — detach yours; their owners detach theirs';
    renderCatalog([
      template({ attached_to_own: 1, attached_to_others: 2, delete_refusal: refusal }),
    ]);
    const held = await screen.findByRole('button', { name: 'Delete' });
    expect(held).toBeDisabled();
    expect(held).toHaveAccessibleDescription(refusal);
  });

  it("draws the delete on the reader's own template alone", async () => {
    renderCatalog([template(), template({ name: 'flags', ...sharedByAnother })], {
      projection: canDelete,
    });
    await screen.findByRole('button', { name: 'Delete' });
    expect(within(rowOf('notes')).getByRole('button', { name: 'Delete' })).toBeEnabled();
    expect(within(rowOf('flags')).queryByRole('button')).toBeNull();
  });

  it.each([
    ['a sharee', canDelete, sharedByAnother],
    ['an administrator who does not own it', fullProjection(), sharedByAnother],
    ['an owner whose role only reads', fullProjection({ admin: false }), unsharedOwnership],
  ])('draws %s no act and no Actions column', async (_who, projection, owned) => {
    renderCatalog([template(owned)], { projection });
    await settleReads();
    expect(rowOf('notes')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).toBeNull();
  });

  it('confirms a delete saying what goes with the template, and shows its refusal', async () => {
    const user = userEvent.setup({ delay: null });
    const deleteStateTemplate = vi.fn().mockRejectedValue(new ApiError('still attached', 409));
    renderCatalog([template()], { client: { deleteStateTemplate } });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Delete notes?' }));
    expect(
      dialog.getByText(
        'Its document goes with it, and its jq functions where it has a jq file; a program calling those functions fails at its next run. This cannot be undone.',
      ),
    ).toBeInTheDocument();
    await clickWhenInteractable(user, dialog.getByRole('button', { name: 'Delete template' }));
    expect(await dialog.findByText('still attached')).toBeInTheDocument();
    expect(deleteStateTemplate).toHaveBeenCalledWith('notes');
  });
});
