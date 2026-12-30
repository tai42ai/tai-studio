/**
 * The variables' table, one row per variable: its name, its value (a secret's masked, an
 * emptied one's said), whose it is, whom it is shared with, and its owner's acts.
 */
import { apiRoutes, type Variable } from '@tai42/api-client';
import {
  ActionMenu,
  type ActionMenuItem,
  Badge,
  CopyField,
  coversOwnerAct,
  OwnershipBadges,
  ownsRecord,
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

import type { VariableAct } from './VariableDialogs';

const MASK = '••••••';

function VariableValue({ variable }: { readonly variable: Variable }): ReactNode {
  if (!variable.has_value) return <span className="tai-status tai-status-err">No value</span>;
  if (variable.secret) {
    return (
      <span className="tai-row">
        <span>{MASK}</span>
        <Badge variant="neutral">Secret</Badge>
      </span>
    );
  }
  return <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{variable.value}</span>;
}

export interface VariablesTableProps {
  readonly variables: readonly Variable[];
  readonly onAct: (act: VariableAct) => void;
}

function VariableRow({
  variable,
  onAct,
}: {
  readonly variable: Variable;
  readonly onAct: VariablesTableProps['onAct'];
}): ReactNode {
  const { state } = useCapabilities();
  const { name, owner } = variable;
  const items: ActionMenuItem[] = [];
  if (coversOwnerAct(state, owner, apiRoutes.put_api_variables_name)) {
    items.push({
      id: 'edit',
      label: 'Edit…',
      onSelect: () => {
        onAct({ act: 'edit', variable });
      },
    });
  }
  if (coversOwnerAct(state, owner, apiRoutes.post_api_variables_name_share)) {
    items.push({
      id: 'share',
      label: 'Share…',
      onSelect: () => {
        onAct({ act: 'share', variable });
      },
    });
  }
  if (coversOwnerAct(state, owner, apiRoutes.delete_api_variables_name)) {
    items.push({
      id: 'delete',
      label: 'Delete',
      danger: true,
      onSelect: () => {
        onAct({ act: 'delete', variable });
      },
    });
  }
  return (
    <TR>
      <TD>
        <CopyField value={name} idPrefix={`variable-name-${name}`} />
      </TD>
      <TD>
        <VariableValue variable={variable} />
      </TD>
      <TD>{ownsRecord(state, owner) ? 'You' : variable.owner_display_name}</TD>
      <TD>
        <OwnershipBadges sharedWith={variable.shared_with} enabled={variable.enabled} />
      </TD>
      <TD>
        <ActionMenu label={`Actions for ${name}`} items={items} />
      </TD>
    </TR>
  );
}

export function VariablesTable({ variables, onAct }: VariablesTableProps): ReactNode {
  return (
    <ScrollRegion label="Variables">
      <Table>
        <THead>
          <TR>
            <TH>Name</TH>
            <TH>Value</TH>
            <TH>Owner</TH>
            <TH>Visibility</TH>
            <TH>
              <span className="tai-visually-hidden">Actions</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {variables.map((variable) => (
            <VariableRow key={variable.name} variable={variable} onAct={onAct} />
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
