# State-binding editor

The one binding shape every door (preset, channel route, schedule, hook, or a
plugin's own door) authors, plus its pure helpers. Lives in the SDK so any plugin
door reuses it; holds no edge to jq (the jq fields render through the host's ambient
`ExpressionFieldContext`, else a plain textarea) and paints from SDK tokens only.

## Doors with and without input injections

The host says per door whether it offers input injections (`inputInjections`). On a door
that offers them the value is the api-client's `StateBinding` and each card has an Inputs
list. On a door that offers none the value is a `StateBindingBase`: its attaches
(`StateAttachBase`) carry no `input_injections` key and the card has no Inputs list.

## Template call names

The `input` jq a row of the card may name (below) are offered as `tjq_…` inserts in an
update's jq fields alone, and only where the host passes `templateCallName`, a
`TemplateCallNaming` that maps the attached state, the template, the jq name and the whole
binding to the call name its runtime knows. `resolveNamedCall` reads such a name back to its
attached state and ref. A call name is made of `a-z`, `0-9` and `_`; a name outside that
alphabet is refused.

## The canonical jq contracts

- **template `input` jq** — input is the record (`.`), declared params bound as
  `$params`; returns the injected value.
- **injection params** — beside a template `input` jq only: required exactly when the
  program declares params, refused when it declares none; over the run input (`.`);
  returns the program's `$params` object.
- **custom injection jq** — over the record (`.`), the run input bound as `$input`; returns
  the value placed at `into`.
- **adapter** — over the tool output (`.`), the run input bound as `$input`; CONSTRUCTS the
  update jq's declared input object.
- **template `update` jq** — over the record subtree (`.`), the adapter's output bound as
  `$input`; returns a template-relative op batch.
- **custom `update` jq** — over the tool output (`.`), the run input bound as `$input` and the
  record as `$record`; returns `[{op, path, value}]`, each path from the record root.
- **`subject_expr`** — optional; a jq yielding the record KEY: a bare key string, or a full subject object. Omitted, the run's context supplies the record of the state's subject kind (a conversation turn supplies its own conversation); a run whose context supplies none is refused.
- **`scope_expr`** — optional; a boolean jq predicate. When it is false, the state is skipped for the run.

## The adapter's parseable shape (round-trip)

A form opens from STORED data; while it is edited its rows stand through every change of
view, an unfinished one too, and are read from the stored jq again only where that jq was
edited. They stand as well while their card's Updates are off the screen: the section folded,
the state's attachments being read, another state picked, a checked template not attached.
`compileAdapter` emits a canonical, parseable object so a stored adapter reopens as the form
it was authored in:

```
{ <key>: (<value>), … }
```

- `<key>` — a bare identifier, or a JSON string when it is not one.
- `<value>` — one of: a field path (an output field `.…`, the whole output `.`, an input
  field `$input…`), a JSON literal, or a raw
  jq expression, each wrapped in `(…)`.

`parseAdapter` inverts it: `parseAdapter(compileAdapter(rows).jq) === rows` where a literal is
already canonical JSON and a path has no leading dot. A shape it does not recognise returns
`null`, and the editor opens the raw-jq escape hatch instead.

A template update that must ride inside ONE jq field is written as the call
`tjq_<callName>(<adapter object>)` (`generateTemplateCall` / `parseTemplateCall`); a field
whose expression is exactly that call reopens as the mapping form, anything else as raw
jq.

A bound state absent on the server, or a checked template its state neither has attached nor
gets by a save, renders the raw jq read-only under a `Template not attached.` error, never a
blank form. When the edited binding names a state the target's own (`inherited`) binding also
names, the state card shows the inherited subject/scope under one of two headings: a
warning, `Overrides the preset's subject`, when this binding sets its own subject; a plain
note, `Uses the preset's subject`, when it leaves the subject empty.

## Templates and the program names

A card lists the templates attached to its state, from the door's attachments read (below),
which carries each one's programs, so a template the reader's catalog does not hold binds as
any other. On the reader's own state it lists the catalog's templates too, and a checked one
the state does not carry yet shows `This template will be attached to the state when you
save.`; on another's state a save attaches nothing, so the attached ones are the whole list.
While the attachments read runs with no answer to show yet, the card says so and takes its
Inputs and Updates off the screen; they come back as they were left. A failed read shows its
error under the template list; neither shows the hint.

An update's or an injection's select offers the programs of its purpose among the attached and
the checked templates. A name is counted over all of those programs, whatever their purpose:
`name` where one bears it, `template.name` where more do. A stored name in either spelling
shows as its program; one that names none shows first, marked `(not listed)`.

## Feeding the editor from a door

The editor fetches nothing; the door runs the reads with its own query stack.
`stateBindingReads(api, tool)` gives the catalog, stored-template and tool-schema reads
plus `stateAttachments(names, states.data)`, one attachments read per state the binding
names (`boundStateNames(value)`, run with `useQueries`); `inheritedBindingReads(api, tool)`
gives the preset list and a preset target's versions. Each read is a plain
`{ queryKey, queryFn, enabled }` object a TanStack `useQuery` accepts as it is. A dependent read is a function of the earlier read's data (`templateNames(storage.data)`,
`presetVersions(presets.data)`), so its gate has one owner. `stateBindingEditorData`
folds the results into the props `StateBindingSection` spreads:

```tsx
const reads = stateBindingReads(api, tool);
const states = useQuery(reads.states);
const stateTemplates = useQuery(reads.stateTemplates);
const storage = useQuery(reads.storage);
const templateNames = useQuery(reads.templateNames(storage.data));
const toolSchema = useQuery(reads.toolSchema);
const boundStates = boundStateNames(value);
const stateAttachments = useQueries({
  queries: reads.stateAttachments(boundStates, states.data),
});
const props = stateBindingEditorData({
  tool,
  states,
  stateTemplates,
  boundStates,
  stateAttachments,
  storage,
  templateNames,
  toolSchema,
});
```

The same results, the preset reads under `inherited` where the door runs them, go to
`stateBindingRefreshReads`, which lists every read behind the editor, so a failed re-read
of any of them shows on the door's failed-refresh line. A door hands that list to its
dialog's `refreshReads`, or registers it with `useRegisterRefreshableReads` inside the
`FailedRefreshBoundary` that holds the editor; a read left off the list fails its re-read
with no line saying so:

```tsx
useRegisterRefreshableReads(
  stateBindingRefreshReads({
    states,
    stateTemplates,
    stateAttachments,
    storage,
    templateNames,
    toolSchema,
  }),
);
```

A save attaches every checked template the state does not carry yet, so the door's save
success calls `invalidateBoundStateAttachments(queryClient, savedBinding)`: it invalidates
each bound state's attachments read and its composite read, and the next form or States
page shows the template as attached.
