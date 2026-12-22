/**
 * The state-template catalog table: name, description, attach count, shipped flag, and a delete
 * drawn only for a caller who may delete a template.
 */
import { apiRoutes, type StateTemplateListItem } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  Button,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useCanWrite,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export interface TemplateCatalogTableProps {
  readonly templates: readonly StateTemplateListItem[];
  readonly onDelete: (name: string) => void;
}

export function TemplateCatalogTable({
  templates,
  onDelete,
}: TemplateCatalogTableProps): ReactNode {
  const canDelete = useCanWrite(apiRoutes.delete_api_state_templates_name.path, 'DELETE');
  return (
    <ScrollRegion label="State templates">
      <Table>
        <THead>
          <TR>
            <TH>Name</TH>
            <TH>Description</TH>
            <TH>Attached to</TH>
            <TH>Shipped</TH>
            {canDelete ? <TH>Actions</TH> : null}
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
              <TD>{template.attached_to}</TD>
              <TD>
                {template.shipped_default ? <Badge variant="neutral">shipped default</Badge> : '—'}
              </TD>
              {canDelete ? (
                <TD>
                  <Button
                    type="button"
                    variant="danger"
                    disabled={template.attached_to > 0}
                    title={
                      template.attached_to > 0
                        ? 'Detach this template from every state before deleting it.'
                        : undefined
                    }
                    onClick={() => {
                      onDelete(template.name);
                    }}
                  >
                    Delete
                  </Button>
                </TD>
              ) : null}
            </TR>
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
