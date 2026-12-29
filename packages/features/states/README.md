# @tai42/feature-states

The States surface for the Studio: a master/detail page over the platform's
subject-keyed state store. Declare a state (base JSON schema, subject kinds,
retention), attach reusable state-template documents, look up and edit a subject's record,
fold subjects together, and read a record's write audit trail. A Consumers tab
lists every holder of a state, each linked to where it lives (presets, hooks,
schedules, conversation configs, and a plugin's own kinds). A change that narrows the stored schema (a re-declare, a
template attach, detach or replace) is saved with a migration program, a jq program run
over every stored record, and a History tab lists the migrations a state went through.
Depends only on `@tai42/studio-sdk`, `@tai42/api-client`, and TanStack Query.

## Usage

```tsx
import { StatesPage } from '@tai42/feature-states';

<StatesPage search={{}} />;
```

## License

Apache-2.0. See the repository `LICENSE`.
