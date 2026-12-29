/**
 * The state-template catalog table: name, description, whose it is and whom it is shared with, how
 * many states use it, shipped flag, and a delete drawn on the caller's own templates where their
 * access reaches it, held with the platform's reason while a state holds the template.
 */
import { apiRoutes, type StateTemplateListItem } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  Button,
  coversOwnerAct,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useCapabilities,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { OwnershipCells, OwnershipHeaders } from './OwnershipCells';

export interface TemplateCatalogTableProps {
  readonly templates: readonly StateTemplateListItem[];
  readonly onDelete: (name: string) => void;
}

export function TemplateCatalogTable({
  templates,
  onDelete,
}: TemplateCatalogTableProps): ReactNode {
  const { state: access } = useCapabilities();
  const canDelete = ({ owner }: StateTemplateListItem): boolean =>
    coversOwnerAct(access, owner, apiRoutes.delete_api_state_templates_name);
  const hasActions = templates.some(canDelete);
  return (
    <ScrollRegion label="State templates">
      <Table>
        <THead>
          <TR>
            <TH>Name</TH>
            <TH>Description</TH>
            <OwnershipHeaders />
            <TH>Used by</TH>
            <TH>Shipped</TH>
            {hasActions ? <TH>Actions</TH> : null}
          </TR>
        </THead>
        <TBody>
          {templates.map((template) => (
            <TR key={template.name}>
              <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>
                <AppLink
                  to="states"
                  search={{ template: template.name }}
                  aria-label={`Open template ${template.name}`}
                >
                  {template.name}
                </AppLink>
              </TD>
              <TD>{template.description || '—'}</TD>
              <OwnershipCells record={template} />
              <TD>
                {`${String(template.attached_to_own)} of your states, ${String(template.attached_to_others)} of others'`}
              </TD>
              <TD>
                {template.shipped_default ? <Badge variant="neutral">shipped default</Badge> : '—'}
              </TD>
              {hasActions ? (
                <TD>
                  {canDelete(template) ? (
                    <Button
                      type="button"
                      variant="danger"
                      disabled={template.delete_refusal !== null}
                      title={template.delete_refusal ?? undefined}
                      onClick={() => {
                        onDelete(template.name);
                      }}
                    >
                      Delete
                    </Button>
                  ) : null}
                </TD>
              ) : null}
            </TR>
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
