/**
 * `ServedEndpointsPage` — the SERVED ENDPOINTS surface the shell mounts at the
 * `servedEndpoints` route (a Connections page): the derived sub-MCP servers
 * (`/api/sub-mcp`), each a slug mapped to a curated subset of tool names served on a
 * transport.
 *
 *  - LIST every entry with its transport and its served endpoint URL
 *    (`mount_url`, copy-to-clipboard) plus a DELETE control guarded by a confirm
 *    `<Dialog>`.
 *  - CREATE a new entry from a slug + a multi-select of tool names
 *    (`GET /api/tools`) + a transport, posted with `POST /api/sub-mcp`. Register is
 *    a SILENT-SWAP upsert server-side, so a slug that already exists is flagged and
 *    the replacement is confirmed before the write.
 *
 * Each control is drawn where the caller's grant reaches its route; the create card says so in
 * its form's place where it does not. Every mutation invalidates `subMcpKey` so the list
 * re-fetches.
 */
import { apiRoutes, type SubMcpMount } from '@tai42/api-client';
import type { PageProps, RadioOption } from '@tai42/studio-sdk';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  CopyField,
  Dialog,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  Field,
  OutsideAccessNote,
  PageHeader,
  RadioGroup,
  ScrollRegion,
  Skeleton,
  Stack,
  Table,
  TBody,
  TD,
  TextInput,
  TH,
  THead,
  TR,
  useApi,
  useCanWrite,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { subMcpKey } from './keys';
import { SubMcpToolsField } from './SubMcpToolsField';
import { useCreateSubMcp } from './use-create-sub-mcp';

/** The transports the sub-MCP build path supports end to end (`http` default). */
const TRANSPORT_OPTIONS: readonly RadioOption[] = [
  { value: 'http', label: 'HTTP' },
  { value: 'sse', label: 'SSE' },
  { value: 'stdio', label: 'stdio' },
];

function DeleteSubMcpDialog({
  slug,
  onConfirm,
}: {
  slug: string;
  onConfirm: (slug: string) => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={`Delete sub-MCP "${slug}"?`}
      description="This removes the derived sub-MCP server. This cannot be undone."
      trigger={
        <Button type="button" variant="ghost">
          Delete
        </Button>
      }
    >
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
        <Button
          type="button"
          onClick={() => {
            setOpen(false);
          }}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="danger"
          onClick={() => {
            onConfirm(slug);
            setOpen(false);
          }}
        >
          Delete
        </Button>
      </div>
    </Dialog>
  );
}

function SubMcpList({
  entries,
  onDelete,
}: {
  entries: readonly [string, SubMcpMount][];
  /** Deletes one server, or `null` where the caller may not. */
  onDelete: ((slug: string) => void) | null;
}): ReactNode {
  return (
    <ScrollRegion label="Sub-MCP servers">
      <Table>
        <THead>
          <TR>
            <TH>Slug</TH>
            <TH>Transport</TH>
            <TH>Endpoint</TH>
            <TH>Tools</TH>
            <TH>
              <span className="tai-visually-hidden">Actions</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {entries.map(([slug, mount]) => (
            <TR key={slug}>
              <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>{slug}</TD>
              <TD>
                <Badge variant="neutral">{mount.transport}</Badge>
              </TD>
              <TD>
                <CopyField
                  value={mount.mount_url}
                  label={`Endpoint for ${slug}`}
                  idPrefix={`sub-mcp-endpoint-${slug}`}
                />
              </TD>
              <TD>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--tai-space-1)' }}>
                  {mount.tools.length === 0 ? (
                    <span style={{ color: 'var(--tai-color-text-muted)' }}>none</span>
                  ) : (
                    mount.tools.map((tool) => (
                      <Badge key={tool} variant="neutral">
                        {tool}
                      </Badge>
                    ))
                  )}
                </div>
              </TD>
              <TD>
                {onDelete === null ? null : <DeleteSubMcpDialog slug={slug} onConfirm={onDelete} />}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

function CreateSubMcpForm(): ReactNode {
  const {
    toolsQuery,
    slugsRead,
    slug,
    setSlug,
    selected,
    transport,
    setTransport,
    slugError,
    toolsError,
    confirmSwap,
    setConfirmSwap,
    toggleTool,
    trimmedSlug,
    wouldSwap,
    runCreate,
    onSubmit,
    create,
  } = useCreateSubMcp();

  return (
    <form
      onSubmit={onSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}
    >
      <Field
        label="Slug"
        description="The identifier for the new sub-MCP server."
        error={slugError}
      >
        <TextInput
          value={slug}
          onChange={(event) => {
            setSlug(event.currentTarget.value);
          }}
          placeholder="my-sub-mcp"
          autoComplete="off"
        />
      </Field>

      {wouldSwap && slugError === undefined ? (
        <p
          role="alert"
          style={{
            margin: 0,
            fontSize: 'var(--tai-text-sm)',
            color: 'var(--tai-color-warn-text)',
          }}
        >
          A sub-MCP named &ldquo;{trimmedSlug}&rdquo; already exists. Registering will replace it.
        </p>
      ) : null}
      {slugsRead.isLoadingError ? (
        <p
          role="alert"
          style={{
            margin: 0,
            fontSize: 'var(--tai-text-sm)',
            color: 'var(--tai-color-warn-text)',
          }}
        >
          {`Could not read the existing sub-MCPs: ${errorMessage(slugsRead.error)}. Whether this slug replaces one is unknown.`}
        </p>
      ) : null}

      <RadioGroup
        label="Transport"
        options={TRANSPORT_OPTIONS}
        value={transport}
        onValueChange={setTransport}
        orientation="horizontal"
        variant="segmented"
      />

      <SubMcpToolsField
        toolsQuery={toolsQuery}
        selected={selected}
        toolsError={toolsError}
        onToggle={toggleTool}
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-3)' }}>
        <Button
          type="submit"
          variant="primary"
          pending={create.isPending}
          pendingLabel="Creating sub-MCP"
        >
          Create sub-MCP
        </Button>
      </div>
      {create.isError ? <ErrorState message={errorMessage(create.error)} /> : null}

      {confirmSwap ? (
        <ConfirmDialog
          title="Replace existing sub-MCP?"
          confirmLabel="Replace sub-MCP"
          pendingLabel="Replacing"
          confirmVariant="danger"
          isPending={create.isPending}
          onConfirm={() => {
            setConfirmSwap(false);
            runCreate();
          }}
          onClose={() => {
            setConfirmSwap(false);
          }}
        >
          <p style={{ margin: 0 }}>
            {`A sub-MCP named “${trimmedSlug}” is already registered. Replacing it swaps its tools and transport for the ones above.`}
          </p>
        </ConfirmDialog>
      ) : null}
    </form>
  );
}

function SubMcpListSection({ canCreate }: { readonly canCreate: boolean }): ReactNode {
  const canDelete = useCanWrite(apiRoutes.delete_api_sub_mcp_slug.path, 'DELETE');
  const api = useApi();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: subMcpKey,
    queryFn: ({ signal }) => api.listSubMcp(signal),
  });

  const remove = useMutation({
    mutationFn: (slug: string) => api.deleteSubMcp(slug),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: subMcpKey }),
  });
  useRegisterRefreshableRead(query);

  if (query.isPending) return <Skeleton height={72} />;
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }

  const entries = Object.entries(query.data);
  return (
    <>
      {entries.length === 0 ? (
        <EmptyState
          title="No sub-MCP servers"
          description={canCreate ? 'Create one below to expose a curated set of tools.' : undefined}
        />
      ) : (
        <SubMcpList
          entries={entries}
          onDelete={
            canDelete
              ? (slug) => {
                  remove.mutate(slug);
                }
              : null
          }
        />
      )}
      {remove.isError ? (
        <div style={{ marginTop: 'var(--tai-space-3)' }}>
          <ErrorState message={errorMessage(remove.error)} />
        </div>
      ) : null}
    </>
  );
}

// The `servedEndpoints` route carries no search params, so the passed props are
// unused; the typed parameter documents the shell → feature contract.
export function ServedEndpointsPage(_props: PageProps<'servedEndpoints'>): ReactNode {
  const canCreate = useCanWrite(apiRoutes.post_api_sub_mcp.path);
  return (
    <Stack>
      <PageHeader eyebrow="Doors" title="Served endpoints" />
      <FailedRefreshBoundary noun="served endpoints">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-6)' }}>
          <Card>
            <h2 style={{ margin: '0 0 var(--tai-space-3)', fontSize: 'var(--tai-text-md)' }}>
              Sub-MCP servers
            </h2>
            <SubMcpListSection canCreate={canCreate} />
          </Card>
          <Card>
            <h2 style={{ margin: '0 0 var(--tai-space-3)', fontSize: 'var(--tai-text-md)' }}>
              Create a sub-MCP
            </h2>
            {canCreate ? (
              <CreateSubMcpForm />
            ) : (
              <OutsideAccessNote>
                Creating a sub-MCP is outside your access — it needs write access to served
                endpoints.
              </OutsideAccessNote>
            )}
          </Card>
        </div>
      </FailedRefreshBoundary>
    </Stack>
  );
}
