/**
 * The Records tab: find a subject's record three ways. The lookup form addresses one
 * record directly (kind + key + target) and opens its record page. The subjects table
 * pages every subject of a chosen kind (keyset "Load more"). The content search runs a
 * server-side match over the records and lists the hits, for a caller whose grant reaches
 * it. Every result opens the record page through the shell router (`?state=&subject=&target=`).
 */
import type {
  ConversationTargetKind,
  StateDetail,
  StateSubject,
  SubjectRow,
} from '@tai42/api-client';
import { apiRoutes, servedConstants } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FeatureDisabled,
  featureDisabledMessage,
  Field,
  inexactNumberError,
  isFeatureDisabled,
  OutsideAccessNote,
  ScrollRegion,
  SearchableSelect,
  Select,
  Skeleton,
  Spinner,
  Table,
  TBody,
  TD,
  TextInput,
  TH,
  THead,
  TR,
  useApi,
  useAppNavigate,
  useCanWrite,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, type SyntheticEvent, useState } from 'react';

import { CheckRecordsCard } from './CheckRecordsCard';
import { HeldSubjectsLine } from './HeldSubjectsLine';
import { conversationTargetsKey, stateSearchKey, stateSubjectsKey, subjectIdentity } from './keys';
import { formatSubjectParam, formatTargetParam } from './record-subject';
import { formatWhen, isoWhen } from './recordTime';
import { useRegisterStatesRead } from './useRegisterStatesRead';

const PERSON_KIND = servedConstants.PERSON_KIND;

/** Every kind of target a record's subject may have, in the order the lookup offers them. */
const TARGET_KINDS = Object.keys({
  agent: true,
  tool: true,
  session: true,
} satisfies Record<ConversationTargetKind, true>);

/** A discovered conversation target, as the target picker offers it. */
interface TargetOption {
  readonly targetKind: string;
  readonly targetName: string;
}

export function RecordsTab({ state }: { readonly state: StateDetail }): ReactNode {
  const api = useApi();
  const navigate = useAppNavigate();

  const kinds = state.subject_kinds;
  const [kind, setKind] = useState(state.default_subject_kind);
  const [key, setKey] = useState('');
  const [targetKind, setTargetKind] = useState('agent');
  const [targetName, setTargetName] = useState('');

  const targetsQuery = useQuery({
    queryKey: conversationTargetsKey,
    queryFn: ({ signal }) => api.listConversationRoutes(signal),
  });
  useRegisterStatesRead(targetsQuery);
  // Several routes may lead to one target.
  const knownTargets = [
    ...new Map(
      (targetsQuery.data?.items ?? []).map((route) => [
        `${route.target_kind}:${route.target_name}`,
        `${route.target_kind} · ${route.target_name}`,
      ]),
    ),
  ];
  // A failed targets read is surfaced, never swallowed to `[]`: the picker drops out
  // with an inline note while the free-entry target field stays usable. A deployment
  // without conversation routes has no known target to offer, which is no failure.
  const targetsError =
    targetsQuery.isLoadingError && !isFeatureDisabled(targetsQuery.error)
      ? errorMessage(targetsQuery.error)
      : null;

  const openRecord = (openKind: string, openKey: string, target: TargetOption): void => {
    navigate('states', {
      state: state.name,
      subject: formatSubjectParam(openKind, openKey),
      target: formatTargetParam(target.targetKind, target.targetName),
    });
  };

  const lookupReady = key.trim() !== '' && targetName.trim() !== '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-5)' }}>
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
          <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Look up a record</h3>
          <div style={{ display: 'flex', gap: 'var(--tai-space-3)', flexWrap: 'wrap' }}>
            <Field label="Kind">
              <Select
                value={kind}
                onValueChange={setKind}
                aria-label="Subject kind"
                options={kinds.map((k) => ({ value: k, label: k }))}
              />
            </Field>
            <Field label="Key">
              <TextInput
                value={key}
                placeholder={kind === PERSON_KIND ? 'person id' : 'subject key'}
                onChange={(event) => {
                  setKey(event.target.value);
                }}
              />
            </Field>
            <Field label="Target kind">
              <Select
                value={targetKind}
                onValueChange={setTargetKind}
                aria-label="Target kind"
                options={TARGET_KINDS.map((k) => ({ value: k, label: k }))}
              />
            </Field>
            <Field label="Target name">
              <TextInput
                value={targetName}
                placeholder="target name"
                onChange={(event) => {
                  setTargetName(event.target.value);
                }}
              />
            </Field>
            {knownTargets.length > 0 ? (
              <Field label="Known targets">
                <SearchableSelect
                  value=""
                  placeholder="Pick a target"
                  aria-label="Known targets"
                  searchLabel="Search targets"
                  onValueChange={(value) => {
                    const [tk, ...rest] = value.split(':');
                    setTargetKind(tk ?? 'agent');
                    setTargetName(rest.join(':'));
                  }}
                  options={knownTargets.map(([value, label]) => ({ value, label }))}
                />
              </Field>
            ) : null}
          </div>
          {targetsError !== null ? (
            <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
              Could not load known targets: {targetsError}. Enter a target above.
            </p>
          ) : null}
          <div>
            <Button
              type="button"
              variant="primary"
              disabled={!lookupReady}
              onClick={() => {
                openRecord(kind, key.trim(), { targetKind, targetName: targetName.trim() });
              }}
            >
              Lookup
            </Button>
          </div>
        </div>
      </Card>

      <SubjectsBrowser
        stateName={state.name}
        kinds={kinds}
        onOpen={(subject) => {
          openRecord(subject.kind, subject.key, {
            targetKind: subject.target_kind,
            targetName: subject.target_name,
          });
        }}
      />

      <CheckRecordsCard
        stateName={state.name}
        kinds={kinds}
        onOpen={(subject) => {
          openRecord(subject.kind, subject.key, {
            targetKind: subject.target_kind,
            targetName: subject.target_name,
          });
        }}
      />

      <RecordSearch
        stateName={state.name}
        onOpen={(subject) => {
          openRecord(subject.kind, subject.key, {
            targetKind: subject.target_kind,
            targetName: subject.target_name,
          });
        }}
      />
    </div>
  );
}

/** The keyset-paged subjects table for a chosen kind. */
function SubjectsBrowser({
  stateName,
  kinds,
  onOpen,
}: {
  readonly stateName: string;
  readonly kinds: readonly string[];
  readonly onOpen: (subject: StateSubject) => void;
}): ReactNode {
  const api = useApi();
  const [kind, setKind] = useState(kinds[0] ?? '');
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [rows, setRows] = useState<SubjectRow[]>([]);

  const query = useQuery({
    queryKey: [...stateSubjectsKey(stateName, kind), cursor ?? 'first'],
    queryFn: ({ signal }) => api.listStateSubjects(stateName, { kind, cursor }, signal),
    enabled: kind !== '',
  });
  useRegisterStatesRead(query);

  const page = query.data;
  const merged =
    page === undefined
      ? rows
      : [
          ...rows,
          ...page.subjects.filter(
            (item) =>
              !rows.some((r) => subjectIdentity(r.subject) === subjectIdentity(item.subject)),
          ),
        ];

  if (query.isError && isFeatureDisabled(query.error)) {
    return <FeatureDisabled feature="States" message={featureDisabledMessage(query.error)} />;
  }

  return (
    <Card>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 'var(--tai-space-2)',
          }}
        >
          <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Subjects</h3>
          <Field label="Kind">
            <Select
              value={kind}
              aria-label="Browse kind"
              onValueChange={(next) => {
                setKind(next);
                setCursor(undefined);
                setRows([]);
              }}
              options={kinds.map((k) => ({ value: k, label: k }))}
            />
          </Field>
        </div>
        {page !== undefined ? <HeldSubjectsLine held={page.held} /> : null}
        {query.isPending && rows.length === 0 ? (
          <Skeleton height={120} />
        ) : query.isLoadingError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : merged.length === 0 ? (
          <EmptyState title="No subjects" description="No record exists for this kind yet." />
        ) : (
          <>
            <ScrollRegion label="Subjects">
              <Table>
                <THead>
                  <TR>
                    <TH>Key</TH>
                    <TH>Target</TH>
                    <TH>Updated</TH>
                    <TH>Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {merged.map((item) => (
                    <TR key={subjectIdentity(item.subject)}>
                      <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>{item.subject.key}</TD>
                      <TD>
                        {item.subject.target_kind} {item.subject.target_name}
                      </TD>
                      <TD style={{ whiteSpace: 'nowrap' }} title={isoWhen(item.updated_at)}>
                        {formatWhen(item.updated_at)}
                      </TD>
                      <TD>
                        <Button
                          type="button"
                          onClick={() => {
                            onOpen(item.subject);
                          }}
                        >
                          Open
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </ScrollRegion>
            {page?.next_cursor != null ? (
              <div>
                <Button
                  type="button"
                  disabled={query.isFetching}
                  onClick={() => {
                    setRows(merged);
                    setCursor(page.next_cursor ?? undefined);
                  }}
                >
                  {query.isFetching ? <Spinner label="Loading" /> : null}
                  Load more
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}

/**
 * The content search: a JSONB containment match over the state's records. The box takes
 * a JSON object (validated client-side); each hit is a subject the record page opens.
 */
function RecordSearch({
  stateName,
  onOpen,
}: {
  readonly stateName: string;
  readonly onOpen: (subject: StateSubject) => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const canSearch = useCanWrite(apiRoutes.post_api_states_name_records_search.path);
  const [draft, setDraft] = useState('');
  const [filters, setFilters] = useState<Record<string, unknown> | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const searchKey = (sought: Record<string, unknown> | null) =>
    stateSearchKey(stateName, sought === null ? '' : JSON.stringify(sought));
  const search = useQuery({
    queryKey: searchKey(filters),
    queryFn: ({ signal }) => api.searchStateRecords(stateName, { filters: filters ?? {} }, signal),
    enabled: filters !== null,
  });
  useRegisterStatesRead(search);

  const onSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(draft);
    } catch {
      setParseError('Enter a JSON object to match records by containment.');
      setFilters(null);
      return;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      setParseError('Enter a JSON object to match records by containment.');
      setFilters(null);
      return;
    }
    const inexact = inexactNumberError(draft);
    if (inexact !== undefined) {
      setParseError(inexact);
      setFilters(null);
      return;
    }
    setParseError(null);
    const next = parsed as Record<string, unknown>;
    // Every press asks the server, a filter searched before included.
    void queryClient.invalidateQueries({ queryKey: searchKey(next) });
    setFilters(next);
  };

  if (search.isError && isFeatureDisabled(search.error)) {
    return <FeatureDisabled feature="States" message={featureDisabledMessage(search.error)} />;
  }

  return (
    <Card>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
        <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Search records</h3>
        {canSearch ? (
          <>
            <form
              style={{ display: 'flex', gap: 'var(--tai-space-2)', alignItems: 'flex-end' }}
              onSubmit={onSubmit}
            >
              <Field
                label="Filters (JSON)"
                description="A JSON object matched against each record by containment."
                error={parseError ?? undefined}
                style={{ flex: 1 }}
              >
                <TextInput
                  value={draft}
                  placeholder='e.g. {"status": "active"}'
                  onChange={(event) => {
                    setDraft(event.target.value);
                  }}
                />
              </Field>
              <Button type="submit" variant="primary" disabled={draft.trim() === ''}>
                Search
              </Button>
            </form>
            {filters === null ? null : search.isPending ? (
              <Skeleton height={80} />
            ) : search.isLoadingError ? (
              <ErrorState
                message={errorMessage(search.error)}
                onRetry={() => void search.refetch()}
              />
            ) : search.data.matches.length === 0 ? (
              <>
                <HeldSubjectsLine held={search.data.held} />
                <EmptyState title="No matches" description="No record contained those filters." />
              </>
            ) : (
              <>
                <HeldSubjectsLine held={search.data.held} />
                {search.data.next_cursor !== null ? (
                  <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>
                    These are the first matches, and there may be more. A narrower filter lists
                    fewer.
                  </p>
                ) : null}
                <ScrollRegion label="Matching records">
                  <Table>
                    <THead>
                      <TR>
                        <TH>Kind</TH>
                        <TH>Key</TH>
                        <TH>Target</TH>
                        <TH>Updated</TH>
                        <TH>Actions</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {search.data.matches.map((item) => (
                        <TR
                          key={`${item.subject.target_kind}:${item.subject.target_name}:${item.subject.kind}:${item.subject.key}`}
                        >
                          <TD>{item.subject.kind}</TD>
                          <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>{item.subject.key}</TD>
                          <TD>
                            {item.subject.target_kind} {item.subject.target_name}
                          </TD>
                          <TD style={{ whiteSpace: 'nowrap' }} title={isoWhen(item.updated_at)}>
                            {formatWhen(item.updated_at)}
                          </TD>
                          <TD>
                            <Button
                              type="button"
                              onClick={() => {
                                onOpen(item.subject);
                              }}
                            >
                              Open
                            </Button>
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </ScrollRegion>
              </>
            )}
          </>
        ) : (
          <OutsideAccessNote>
            Searching records is outside your access — it needs write access to states.
          </OutsideAccessNote>
        )}
      </div>
    </Card>
  );
}
