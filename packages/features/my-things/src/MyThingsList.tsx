/**
 * The caller's things: a table, one row per thing, or one card per thing on a phone. Either
 * way an entry shows the kind's noun, what the kind's own list calls the thing with its name
 * where the two differ, whom it is shared with, and the menu of the acts it is offered.
 */
import type { MyThing } from '@tai42/api-client';
import {
  ActionMenu,
  Badge,
  Card,
  EntityCardGrid,
  ScrollRegion,
  type SharedWith,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useBreakpoint,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { ShareableThing } from './MyThingShareDialog';

const LIST_LABEL = 'My things';

/** "Private", "Everyone", "1 person" or "<n> people". */
function sharedWithWords(sharedWith: SharedWith): string {
  if (sharedWith === null) return 'Private';
  if (sharedWith === '*') return 'Everyone';
  return sharedWith.length === 1 ? '1 person' : `${String(sharedWith.length)} people`;
}

function ThingName({ thing }: { readonly thing: MyThing }): ReactNode {
  return (
    <>
      <span className="tai-row">
        {thing.label}
        {thing.enabled ? null : <Badge variant="danger">Disabled by an administrator</Badge>}
      </span>
      {thing.label === thing.name ? null : <div className="tai-muted">{thing.name}</div>}
    </>
  );
}

export interface MyThingsListProps {
  readonly things: readonly MyThing[];
  readonly mayShare: (thing: MyThing) => thing is ShareableThing;
  readonly onShare: (thing: ShareableThing) => void;
}

function ThingMenu({
  thing,
  mayShare,
  onShare,
}: Omit<MyThingsListProps, 'things'> & { readonly thing: MyThing }): ReactNode {
  return (
    <ActionMenu
      label={`Actions for ${thing.label}`}
      items={
        mayShare(thing)
          ? [
              {
                id: 'share',
                label: 'Share…',
                onSelect: () => {
                  onShare(thing);
                },
              },
            ]
          : []
      }
    />
  );
}

const keyOf = (thing: MyThing): string => `${thing.kind}/${thing.name}`;

export function MyThingsList({ things, ...acts }: MyThingsListProps): ReactNode {
  const { isPhone } = useBreakpoint();
  if (isPhone) {
    return (
      <EntityCardGrid aria-label={LIST_LABEL}>
        {things.map((thing) => (
          <div key={keyOf(thing)} role="listitem">
            <Card>
              <div className="tai-stack tai-stack-2">
                <span className="tai-muted">{thing.noun.one}</span>
                <div>
                  <ThingName thing={thing} />
                </div>
                <span>Shared with: {sharedWithWords(thing.shared_with)}</span>
                <ThingMenu thing={thing} {...acts} />
              </div>
            </Card>
          </div>
        ))}
      </EntityCardGrid>
    );
  }
  return (
    <ScrollRegion label={LIST_LABEL}>
      <Table>
        <THead>
          <TR>
            <TH>Kind</TH>
            <TH>Name</TH>
            <TH>Shared with</TH>
            <TH>Actions</TH>
          </TR>
        </THead>
        <TBody>
          {things.map((thing) => (
            <TR key={keyOf(thing)}>
              <TD>{thing.noun.one}</TD>
              <TD>
                <ThingName thing={thing} />
              </TD>
              <TD>{sharedWithWords(thing.shared_with)}</TD>
              <TD>
                <ThingMenu thing={thing} {...acts} />
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
