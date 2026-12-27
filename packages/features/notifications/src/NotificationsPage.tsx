/**
 * The `/notifications` feature page: the signed-in principal's notifications.
 *
 * `GET /api/notifications` answers the caller the records of its principal — those
 * addressed to it, sent by its own things or about them, and, for an administrator,
 * the deployment-wide ones. The feed is read through `useApi()` + TanStack Query as a
 * `{ notifications }` list, newest-first, and rendered as a vertical list of cards — the
 * same inbox idiom the interactions surface uses — so each record shows its FULL stored
 * shape: the message between its `header` and `footer`, any display media, any shared
 * `location`, any tappable `options` or `sections` the send offered, any pre-approved
 * `template`, and the recipient / audience / timestamp / about metadata.
 *
 * The view is a state machine — loading → `<Skeleton>`, error → `<ErrorState>`
 * (loud, always visible; a 401 is not special-cased), empty → `<EmptyState>` — so a
 * failed request is never a silent empty render. The feed arrives whole (no cursor
 * door), so pagination is a client-side "Show more" reveal that keeps the initial
 * render — and the images it may load — bounded.
 *
 * Every server-supplied value renders as escaped React text; the ONLY attribute
 * sinks are the media renderer's gated ones and a link option's gated `href`. There is no
 * HTML sink anywhere on this page.
 */
import type { ChannelTemplate, MeProjection, Notification } from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  ExternalLinkButton,
  FailedRefreshBoundary,
  isFullProjection,
  PageHeader,
  type PageProps,
  Skeleton,
  Stack,
  useApi,
  useCapabilities,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';
import { useId, useState } from 'react';

import { notificationsKey } from './keys';
import { NotificationMedia } from './media';

/** How many notifications the inbox reveals per page. The feed arrives whole (each
 *  record possibly carrying an inline data-URI image), so a client-side reveal keeps
 *  the first paint — and its image loads — bounded; "Show more" widens the window in
 *  place. */
const PAGE_SIZE = 20;

const mutedStyle: CSSProperties = {
  color: 'var(--tai-color-text-muted)',
};

const cardBodyStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-3)',
};

const messageStyle: CSSProperties = {
  margin: 0,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
};

const chipRowStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 'var(--tai-space-2)',
};

const labelStyle: CSSProperties = {
  ...mutedStyle,
  fontSize: 'var(--tai-text-sm)',
};

const metaRowStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 'var(--tai-space-1) var(--tai-space-4)',
  fontSize: 'var(--tai-text-sm)',
  ...mutedStyle,
};

const blockStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-1)',
};

const sectionRowsStyle: CSSProperties = {
  ...blockStyle,
  listStyle: 'none',
  margin: 0,
  padding: 0,
};

/**
 * An ISO-8601 timestamp rendered for humans. An unparseable value is shown verbatim
 * rather than swallowed.
 */
function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

/** The options the send offered. A reply is display-only in the inbox — there is no
 *  conversation for it to enter — so it renders as an inert chip; a link opens its
 *  address, and one that is not an http(s) address stays text. */
function OptionChips({ options }: { readonly options: readonly NotificationOption[] }): ReactNode {
  return (
    <div style={blockStyle} data-testid="notification-options">
      <span style={labelStyle}>Options offered</span>
      <div style={chipRowStyle}>
        {options.map((option, index) =>
          option.kind === 'link' ? (
            <ExternalLinkButton key={index} url={option.url}>
              {option.label}
            </ExternalLinkButton>
          ) : (
            <Badge key={index} variant="neutral">
              {option.text}
            </Badge>
          ),
        )}
      </div>
    </div>
  );
}

/** One titled group of the replies a send offered, each with its second line. */
function SectionBlock({ section }: { readonly section: NotificationSection }): ReactNode {
  const titleId = useId();
  return (
    <div style={blockStyle}>
      <span id={titleId} style={labelStyle}>
        {section.title}
      </span>
      <ul aria-labelledby={titleId} style={sectionRowsStyle}>
        {section.rows.map((row, index) => (
          <li key={index} style={chipRowStyle}>
            <Badge variant="neutral">{row.text}</Badge>
            {row.description != null ? <span style={labelStyle}>{row.description}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A shared place: its name and address where given, and its coordinates. */
function LocationBlock({ location }: { readonly location: NotificationLocation }): ReactNode {
  return (
    <div style={blockStyle} data-testid="notification-location">
      <span style={labelStyle}>Location</span>
      {location.name != null ? <span>{location.name}</span> : null}
      {location.address != null ? <span>{location.address}</span> : null}
      <span className="tai-mono">{`${String(location.latitude)}, ${String(location.longitude)}`}</span>
    </div>
  );
}

/** One option a notify offered: a reply option or a link option. */
type NotificationOption = NonNullable<Notification['options']>[number];
type NotificationSection = NonNullable<Notification['sections']>[number];
type NotificationLocation = NonNullable<Notification['location']>;

/** A pre-approved channel template the send carried: its name + language. The
 *  template's runtime arguments ride in an opaque, per-channel `parameters` object
 *  the Studio threads unopened, so they are not rendered here. */
function TemplateBlock({ template }: { readonly template: ChannelTemplate }): ReactNode {
  return (
    <div style={blockStyle} data-testid="notification-template">
      <span style={labelStyle}>Template</span>
      <div style={chipRowStyle}>
        <Badge variant="neutral">{template.name}</Badge>
        <Badge variant="neutral">{template.language}</Badge>
      </div>
    </div>
  );
}

/** What a record is about, as its meta row names it: the registered kind's key and the
 *  record's name, or the run's id. */
function aboutText(about: NonNullable<Notification['about']>): string {
  return 'run' in about ? `run ${about.run}` : `${about.kind} ${about.name}`;
}

/**
 * The empty state's line, by who reads: an administrator also reads the deployment's records,
 * and an owned key its own alone unless its owner is an administrator, which the projection
 * does not say.
 */
export function emptyNotificationsText(projection: MeProjection | null): string {
  if (projection !== null && isFullProjection(projection)) {
    return "Notifications addressed to you, sent by your things or about them, and the deployment's appear here.";
  }
  if (projection !== null && projection.owner_user_id !== null) {
    return "Notifications of this key's own acts and runs appear here. Its owner's appear only where the owner is an administrator.";
  }
  return 'Notifications addressed to you, sent by your things or about them, appear here.';
}

/** Whom a record went to, when, and what it is about. */
function MetaRow({ notification }: { readonly notification: Notification }): ReactNode {
  return (
    <div style={metaRowStyle} data-testid="notification-meta">
      {notification.recipient != null ? <span>Recipient: {notification.recipient}</span> : null}
      {notification.audience != null ? <span>Audience: {notification.audience}</span> : null}
      <span>{formatTimestamp(notification.created_at)}</span>
      {notification.about != null ? <span>About: {aboutText(notification.about)}</span> : null}
    </div>
  );
}

/** One notification, rendered with its full stored shape. */
function NotificationCard({ notification }: { readonly notification: Notification }): ReactNode {
  const hasMedia = Array.isArray(notification.media) && notification.media.length > 0;
  const hasOptions = Array.isArray(notification.options) && notification.options.length > 0;
  return (
    <Card>
      <div
        style={cardBodyStyle}
        data-testid="notification-card"
        data-notification-id={notification.id}
      >
        {notification.header != null ? <NotificationMedia media={[notification.header]} /> : null}
        {notification.message.trim() !== '' ? (
          <p style={messageStyle}>{notification.message}</p>
        ) : null}
        {hasMedia ? <NotificationMedia media={notification.media ?? []} /> : null}
        {notification.location != null ? <LocationBlock location={notification.location} /> : null}
        {hasOptions ? <OptionChips options={notification.options ?? []} /> : null}
        {(notification.sections ?? []).map((section, index) => (
          <SectionBlock key={index} section={section} />
        ))}
        {notification.footer != null ? <span style={labelStyle}>{notification.footer}</span> : null}
        {notification.template != null ? <TemplateBlock template={notification.template} /> : null}
        <MetaRow notification={notification} />
      </div>
    </Card>
  );
}

/**
 * The notifications page. The `notifications` route carries no search parameters
 * ({@link PageProps}'s `search` is the empty object here), so the component declares
 * the shell's `PageProps<'notifications'>` contract for its call site but reads
 * nothing from it.
 */
export const NotificationsPage: (props: PageProps<'notifications'>) => ReactNode = () => {
  const api = useApi();
  const { state } = useCapabilities();
  const [visible, setVisible] = useState(PAGE_SIZE);
  const feed = useQuery({
    queryKey: notificationsKey,
    queryFn: ({ signal }) => api.listNotifications(signal),
  });

  const projection = state.status === 'ready' ? state.projection : null;

  let body: ReactNode;
  if (feed.isPending) {
    body = (
      <Card>
        <Skeleton height={160} />
      </Card>
    );
  } else if (feed.isLoadingError) {
    body = (
      <Card>
        <ErrorState message={errorMessage(feed.error)} onRetry={() => void feed.refetch()} />
      </Card>
    );
  } else if (feed.data.notifications.length === 0) {
    body = (
      <Card>
        <EmptyState title="No notifications" description={emptyNotificationsText(projection)} />
      </Card>
    );
  } else {
    // The feed is served newest-first; render it in place. Only the first `visible`
    // records mount, so the initial paint (and any inline images it loads) is bounded.
    const all = feed.data.notifications;
    const shown = all.slice(0, visible);
    const remaining = all.length - shown.length;
    body = (
      <Stack gap={4}>
        <ul data-testid="notifications-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {shown.map((notification) => (
            <li key={notification.id} style={{ marginBottom: 'var(--tai-space-4)' }}>
              <NotificationCard notification={notification} />
            </li>
          ))}
        </ul>
        {remaining > 0 ? (
          <div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setVisible((count) => count + PAGE_SIZE);
              }}
            >
              Show more ({remaining.toLocaleString()})
            </Button>
          </div>
        ) : null}
      </Stack>
    );
  }

  return (
    <Stack gap={6}>
      <PageHeader eyebrow="Activity" title="Notifications" />
      <FailedRefreshBoundary noun="notifications" reads={[feed]}>
        {body}
      </FailedRefreshBoundary>
    </Stack>
  );
};
