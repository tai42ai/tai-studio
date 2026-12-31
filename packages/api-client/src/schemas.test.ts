/**
 * Schema-level tests of the api-client's response schemas — the generated schemas under
 * the client's names, and the hand-written remainders. A value outside a published enum,
 * a missing required field and a wrong type each fail the parse loudly.
 */
import { describe, expect, it } from 'vitest';

import * as schemas from './schemas';

describe('interaction add-frame schema — server_verified', () => {
  const base = {
    interaction_id: 'q1',
    group_id: 'g1',
    answer_format: 'external',
    question: 'Approve the deploy',
    created_at: '2026-07-04T00:00:00Z',
    timeout_at: '2026-07-04T00:05:00Z',
    sensitive: false,
    format_payload: null,
  };

  it('accepts a frame carrying server_verified: true', () => {
    const parsed = schemas.interaction.parse({ ...base, server_verified: true });
    expect(parsed.server_verified).toBe(true);
  });

  it('reads server_verified as null when the frame omits it', () => {
    const parsed = schemas.interaction.parse(base);
    expect(parsed.server_verified).toBeNull();
  });

  it('rejects a non-boolean server_verified', () => {
    expect(() => schemas.interaction.parse({ ...base, server_verified: 'yes' })).toThrow();
  });
});

describe('interaction add-frame schema — channel', () => {
  const base = {
    interaction_id: 'q1',
    group_id: 'g1',
    answer_format: 'text',
    question: 'Reply on your phone',
    created_at: '2026-07-11T00:00:00Z',
    timeout_at: '2026-07-11T00:05:00Z',
    sensitive: false,
    format_payload: null,
  };

  it('surfaces the channel name when the frame carries one', () => {
    const parsed = schemas.interaction.parse({ ...base, channel: 'telegram' });
    expect(parsed.channel).toBe('telegram');
  });

  it('reads channel as null when the frame omits it', () => {
    const parsed = schemas.interaction.parse(base);
    expect(parsed.channel).toBeNull();
  });

  it('rejects a non-string channel', () => {
    expect(() => schemas.interaction.parse({ ...base, channel: 7 })).toThrow();
  });
});

describe('interaction add-frame schema — attribution (recipient/origin/audience)', () => {
  const base = {
    interaction_id: 'q1',
    group_id: 'g1',
    answer_format: 'text',
    question: 'Reply on your phone',
    created_at: '2026-07-11T00:00:00Z',
    timeout_at: '2026-07-11T00:05:00Z',
    sensitive: false,
    format_payload: null,
  };

  it('surfaces the attribution fields when the frame carries them', () => {
    const parsed = schemas.interaction.parse({
      ...base,
      recipient: 'wa:+15551234',
      origin: 'run-abc',
      audience: 'user-42',
    });
    expect(parsed.recipient).toBe('wa:+15551234');
    expect(parsed.origin).toBe('run-abc');
    expect(parsed.audience).toBe('user-42');
  });

  it('reads each attribution field as null when the frame omits it', () => {
    const parsed = schemas.interaction.parse(base);
    expect(parsed.recipient).toBeNull();
    expect(parsed.origin).toBeNull();
    expect(parsed.audience).toBeNull();
  });

  it('rejects a non-string recipient', () => {
    expect(() => schemas.interaction.parse({ ...base, recipient: 7 })).toThrow();
  });

  it('rejects a non-string origin', () => {
    expect(() => schemas.interaction.parse({ ...base, origin: 7 })).toThrow();
  });

  it('rejects a non-string audience', () => {
    expect(() => schemas.interaction.parse({ ...base, audience: 7 })).toThrow();
  });
});

describe('interaction add-frame schema — media', () => {
  const base = {
    interaction_id: 'q1',
    group_id: 'g1',
    answer_format: 'select',
    question: 'Which product?',
    created_at: '2026-07-17T00:00:00Z',
    timeout_at: '2026-07-17T00:05:00Z',
    sensitive: false,
    format_payload: null,
  };

  it('reads media as null when the frame omits it', () => {
    expect(schemas.interaction.parse(base).media).toBeNull();
  });

  it('carries one result per media item: its value, or why it did not parse', () => {
    const parsed = schemas.interaction.parse({
      ...base,
      media: [
        { kind: 'image', url: 'https://x/y.png' },
        { kind: 'document', url: 42 },
        'not-an-object',
      ],
    });
    expect(parsed.media).toEqual([
      {
        malformed: false,
        value: { kind: 'image', url: 'https://x/y.png', caption: null, filename: null },
      },
      { malformed: true, reason: 'url: Invalid input: expected string, received number' },
      { malformed: true, reason: 'Invalid input: expected object, received string' },
    ]);
  });

  it('rejects a present non-array media (a gross frame malformation)', () => {
    expect(() => schemas.interaction.parse({ ...base, media: 'not-an-array' })).toThrow();
  });
});

describe('interaction schema — the typed blocks of the payload', () => {
  const base = {
    interaction_id: 'q1',
    group_id: 'g1',
    answer_format: 'form',
    question: 'Which plan?',
    created_at: '2026-07-17T00:00:00Z',
    timeout_at: '2026-07-17T00:05:00Z',
    sensitive: false,
  };
  const schema = { type: 'object', properties: { plan: { type: 'string' } } };

  it('moves each block out of format_payload into its typed member', () => {
    const parsed = schemas.interaction.parse({
      ...base,
      format_payload: {
        schema,
        wording: { form: { submit: 'Send' } },
        data: { values: { plan: 'pro' } },
        pages: [{ title: 'Plan', elements: [{ kind: 'field', name: 'plan' }] }],
        reactions: { field_changed: ['plan'] },
      },
    });
    expect(parsed.format_payload).toEqual({ schema });
    expect(parsed.wording).toEqual({ malformed: false, value: { form: { submit: 'Send' } } });
    expect(parsed.data).toEqual({
      malformed: false,
      value: { values: { plan: 'pro' }, options: {} },
    });
    expect(parsed.pages).toEqual({
      malformed: false,
      value: [
        {
          title: 'Plan',
          elements: [{ kind: 'field', name: 'plan' }],
          kind: 'input',
          button_label: null,
        },
      ],
    });
    expect(parsed.reactions).toEqual({
      malformed: false,
      value: { field_changed: ['plan'], page_advanced: [], submitted: false, choices: [] },
    });
  });

  it.each([
    ['no payload', undefined],
    ['a null payload', null],
    ['a payload without them', {}],
    ['null blocks', { wording: null, data: null, pages: null, reactions: null }],
  ])('reads every block as null from %s', (_case, format_payload) => {
    expect(schemas.interaction.parse({ ...base, format_payload })).toMatchObject({
      format_payload: {},
      wording: null,
      data: null,
      pages: null,
      reactions: null,
    });
  });

  it.each([
    [
      'wording',
      { form: { submit: 7 } },
      'form.submit: Invalid input: expected string, received number',
    ],
    [
      'data',
      { options: { plan: 'x' } },
      'options.plan: Invalid input: expected array, received string',
    ],
    ['pages', [{ elements: [] }], '[0].title: Invalid input: expected string, received undefined'],
    ['reactions', 'x', 'Invalid input: expected object, received string'],
  ] as const)(
    'carries a malformed %s with its reason, the rest of the question intact',
    (name, block, reason) => {
      const parsed = schemas.interaction.parse({
        ...base,
        format_payload: { schema, [name]: block },
      });
      expect(parsed[name]).toEqual({ malformed: true, reason });
      expect(parsed.format_payload).toEqual({ schema });
      expect(parsed.question).toBe('Which plan?');
    },
  );

  it('rejects a present non-object format_payload (a gross frame malformation)', () => {
    expect(() => schemas.interaction.parse({ ...base, format_payload: 'oops' })).toThrow();
  });
});

describe('interactionMediaItem schema', () => {
  it('accepts an image item with an omitted caption, read as null', () => {
    const parsed = schemas.interactionMediaItem.parse({ kind: 'image', url: 'https://x/y.png' });
    expect(parsed.kind).toBe('image');
    expect(parsed.caption).toBeNull();
  });

  it('accepts a link item with an explicit null caption', () => {
    const parsed = schemas.interactionMediaItem.parse({
      kind: 'link',
      url: 'https://x',
      caption: null,
    });
    expect(parsed.caption).toBeNull();
  });

  it('accepts a caption string', () => {
    const parsed = schemas.interactionMediaItem.parse({
      kind: 'image',
      url: 'data:image/png;base64,AAAA',
      caption: 'A widget',
    });
    expect(parsed.caption).toBe('A widget');
  });

  it('accepts the document, video and audio kinds the server publishes', () => {
    for (const kind of ['document', 'video', 'audio'] as const) {
      expect(schemas.interactionMediaItem.parse({ kind, url: 'https://x' }).kind).toBe(kind);
    }
  });

  it('rejects an unknown kind, a missing url, and a non-string url', () => {
    expect(() =>
      schemas.interactionMediaItem.parse({ kind: 'sticker', url: 'https://x' }),
    ).toThrow();
    expect(() => schemas.interactionMediaItem.parse({ kind: 'image' })).toThrow();
    expect(() => schemas.interactionMediaItem.parse({ kind: 'image', url: 42 })).toThrow();
  });
});

describe('attachmentMediaItem schema — applied per item by the transcript renderer', () => {
  it('parses image/document/audio/video items with an optional filename', () => {
    const url = `/api/interactions/media/${'a'.repeat(43)}`;
    for (const kind of ['image', 'document', 'audio', 'video'] as const) {
      const parsed = schemas.attachmentMediaItem.parse({ kind, url });
      expect(parsed.kind).toBe(kind);
      expect(parsed.filename).toBeNull();
    }
    const doc = schemas.attachmentMediaItem.parse({
      kind: 'document',
      url,
      filename: 'report.pdf',
    });
    expect(doc.filename).toBe('report.pdf');
    // An explicit null caption/filename parses to null, not a failure.
    const nulls = schemas.attachmentMediaItem.parse({
      kind: 'image',
      url,
      caption: null,
      filename: null,
    });
    expect(nulls.caption).toBeNull();
    expect(nulls.filename).toBeNull();
  });

  it('rejects an unknown kind and a missing url', () => {
    const url = `/api/interactions/media/${'a'.repeat(43)}`;
    expect(() => schemas.attachmentMediaItem.parse({ kind: 'sticker', url })).toThrow();
    expect(() => schemas.attachmentMediaItem.parse({ kind: 'document' })).toThrow();
    expect(() => schemas.attachmentMediaItem.parse({ kind: 'image', url: 42 })).toThrow();
  });
});

describe('conversationMessage schema — an ask send record', () => {
  const base = {
    message_id: 's1',
    route_name: 'chat',
    door: 'channel',
    thread_id: 'chat/+1',
    client_address: '+1',
    caller_principal: null,
    origin: 'send',
    sent_by: 'ask',
    inbound_text: '',
    answer_status: 'answered',
    answer: 'proceed?',
    delivery_status: 'delivered',
    created_at: 1,
    updated_at: 2,
  };

  it('decodes the caller-scoped read, which carries only the ask flag, the reply answer and its quote', () => {
    const parsed = schemas.conversationMessage.parse({
      ...base,
      ask: { sensitive: false },
      ask_reply: { answer: 'yes', reply_to: null },
    });
    expect(parsed.ask).toEqual({
      sensitive: false,
      interaction_id: null,
      answer_format: null,
      attempts: null,
      timed_out_attempts: null,
    });
    expect(parsed.ask_reply).toEqual({
      answer: 'yes',
      medium_message_id: null,
      answered_at: null,
      reply_to: null,
    });
  });

  it('decodes the quote an ask reply carries', () => {
    const parsed = schemas.conversationMessage.parse({
      ...base,
      ask_reply: {
        answer: 'yes',
        reply_to: { message_id: 'wamid.1', status: 'found', text: 'proceed?' },
      },
    });
    expect(parsed.ask_reply?.reply_to).toEqual({
      message_id: 'wamid.1',
      status: 'found',
      text: 'proceed?',
    });
  });

  it('decodes the admin read with every ask field', () => {
    const parsed = schemas.conversationMessage.parse({
      ...base,
      ask: {
        sensitive: true,
        interaction_id: 'i-1',
        answer_format: 'text',
        attempts: 2,
        timed_out_attempts: [1],
      },
      ask_reply: { answer: null, medium_message_id: 'r-1', answered_at: '2027-01-15T08:00:00Z' },
    });
    expect(parsed.ask?.interaction_id).toBe('i-1');
    expect(parsed.ask_reply?.answered_at).toBe('2027-01-15T08:00:00Z');
  });

  it('refuses a mistyped admin ask field', () => {
    expect(() =>
      schemas.conversationMessage.parse({ ...base, ask: { sensitive: false, attempts: 'two' } }),
    ).toThrow();
  });
});

describe('conversationMessage schema — inbound_attachments', () => {
  const base = {
    message_id: 'm1',
    route_name: 'chat',
    door: 'channel',
    thread_id: 'chat/+1',
    client_address: '+1',
    caller_principal: null,
    inbound_text: 'here',
    inbound_attachments: null,
    answer_status: 'answered',
    answer: 'ok',
    successor_id: null,
    origin: 'client',
    delivery_status: 'delivered',
    created_at: 1,
    updated_at: 2,
  };

  it('decodes inbound_attachments as null (the no-attachments wire shape)', () => {
    const parsed = schemas.conversationMessage.parse(base);
    expect(parsed.inbound_attachments).toBeNull();
  });

  it('decodes an inbound_attachments array', () => {
    const url = `/api/interactions/media/${'a'.repeat(43)}`;
    const parsed = schemas.conversationMessage.parse({
      ...base,
      inbound_attachments: [{ kind: 'image', url }],
    });
    expect(parsed.inbound_attachments).toHaveLength(1);
  });

  it('reads an omitted inbound_attachments as null', () => {
    const { inbound_attachments: _omitted, ...withoutKey } = base;
    expect(schemas.conversationMessage.parse(withoutKey).inbound_attachments).toBeNull();
  });

  it('refuses a malformed member (the published attachment shape)', () => {
    const url = `/api/interactions/media/${'a'.repeat(43)}`;
    expect(() =>
      schemas.conversationMessage.parse({
        ...base,
        inbound_attachments: [{ kind: 'image', url }, { junk: true }],
      }),
    ).toThrow();
  });

  it('rejects a present non-array inbound_attachments (a gross record malformation)', () => {
    expect(() =>
      schemas.conversationMessage.parse({ ...base, inbound_attachments: 'nope' }),
    ).toThrow();
  });
});

describe('form per-send data schemas — applied by the form preview', () => {
  it('formOption accepts a value with a label, with a null label, and with none', () => {
    expect(schemas.formOption.parse({ value: 'a', label: 'Option A' })).toEqual({
      value: 'a',
      label: 'Option A',
      description: null,
    });
    expect(schemas.formOption.parse({ value: 'a', label: null }).label).toBeNull();
    expect(schemas.formOption.parse({ value: 'a' }).label).toBeNull();
  });

  it('formOption carries a description second line, with a null description, and with none', () => {
    expect(
      schemas.formOption.parse({ value: 'a', label: 'Option A', description: 'Second line' }),
    ).toEqual({ value: 'a', label: 'Option A', description: 'Second line' });
    expect(schemas.formOption.parse({ value: 'a', description: null }).description).toBeNull();
    expect(schemas.formOption.parse({ value: 'a' }).description).toBeNull();
  });

  it('formOption rejects a missing or non-string value', () => {
    expect(() => schemas.formOption.parse({ label: 'x' })).toThrow();
    expect(() => schemas.formOption.parse({ value: 7 })).toThrow();
  });

  it('formOption rejects a non-string description', () => {
    expect(() => schemas.formOption.parse({ value: 'a', description: 7 })).toThrow();
  });

  it('formData defaults values and options to empty objects', () => {
    expect(schemas.formData.parse({})).toEqual({ values: {}, options: {} });
  });

  it('formData carries prefilled values and per-field option lists', () => {
    const parsed = schemas.formData.parse({
      values: { count: 2, notes: 'note text' },
      options: { date: [{ value: 'a', label: 'Option A' }, { value: 'b' }] },
    });
    expect(parsed.values).toEqual({ count: 2, notes: 'note text' });
    expect(parsed.options.date).toHaveLength(2);
  });

  it('formData rejects a non-array option list and a malformed option', () => {
    expect(() => schemas.formData.parse({ options: { date: 'x' } })).toThrow();
    expect(() => schemas.formData.parse({ options: { date: [{ label: 'x' }] } })).toThrow();
  });

  it('formPage carries a title and its ordered elements; formPages is the ordered list', () => {
    const pages = schemas.formPages.parse([
      {
        title: 'Basics',
        elements: [
          { kind: 'field', name: 'date' },
          { kind: 'field', name: 'count' },
        ],
      },
      { title: 'Extras', elements: [{ kind: 'field', name: 'notes' }] },
    ]);
    expect(pages).toHaveLength(2);
    // `kind` and `button_label` default to an input page with no button label.
    expect(pages[0]).toEqual({
      title: 'Basics',
      elements: [
        { kind: 'field', name: 'date' },
        { kind: 'field', name: 'count' },
      ],
      kind: 'input',
      button_label: null,
    });
  });

  it('formPage carries a per-send button_label, else null', () => {
    const elements = [{ kind: 'field', name: 'date' }];
    const labelled = schemas.formPage.parse({
      title: 'Basics',
      elements,
      button_label: 'Continue',
    });
    expect(labelled.button_label).toBe('Continue');
    expect(schemas.formPage.parse({ title: 'Basics', elements }).button_label).toBeNull();
  });

  it('wording carries the form chapter: back, submit and per-field choice labels', () => {
    const parsed = schemas.wording.parse({
      form: {
        back: 'Previous',
        submit: 'Send it',
        fields: { lane: { choice_label: 'Pick a lane' } },
      },
    });
    expect(parsed.form?.back).toBe('Previous');
    expect(parsed.form?.submit).toBe('Send it');
    expect(parsed.form?.fields?.lane?.choice_label).toBe('Pick a lane');
  });

  it('wording carries a per-field invalid sentence beside the choice label', () => {
    const parsed = schemas.wording.parse({
      form: { fields: { code: { invalid: 'Use three capital letters' } } },
    });
    expect(parsed.form?.fields?.code?.invalid).toBe('Use three capital letters');
    expect(parsed.form?.fields?.code?.choice_label).toBeUndefined();
  });

  it('wording carries the choice and answer chapters, decline and submit among them', () => {
    const parsed = schemas.wording.parse({
      choice: { label: 'Pick a lane' },
      answer: {
        open: 'Open the survey',
        confirm: 'Approve',
        decline: 'No thanks',
        submit: 'Send',
        reply_hint: 'Type your full name',
      },
    });
    expect(parsed.choice?.label).toBe('Pick a lane');
    expect(parsed.answer).toMatchObject({
      open: 'Open the survey',
      confirm: 'Approve',
      decline: 'No thanks',
      submit: 'Send',
      reply_hint: 'Type your full name',
    });
  });

  it('wording carries the web-only chapters the inbox does not draw (lines, answer_page, status)', () => {
    const parsed = schemas.wording.parse({
      answer: { rejected: 'Not quite: {reason}', rejected_final: 'Closed now.' },
      lines: { answer_link: 'Answer here: {url}', deadline: 'By {deadline}' },
      answer_page: {
        confirm: { heading: 'Confirm', text: 'Click to submit.' },
        form: { failed: 'It did not send.', choose_one: 'Choose at least one.' },
      },
      status: {
        answered: 'Answered',
        countdown: { seconds_left: '{seconds} seconds left', under_minute: 'Under a minute' },
      },
    });
    expect(parsed.answer?.rejected).toBe('Not quite: {reason}');
    expect(parsed.lines?.answer_link).toBe('Answer here: {url}');
    expect(parsed.answer_page?.confirm?.heading).toBe('Confirm');
    expect(parsed.answer_page?.form?.failed).toBe('It did not send.');
    expect(parsed.status?.answered).toBe('Answered');
    expect(parsed.status?.countdown?.seconds_left).toBe('{seconds} seconds left');
  });

  it('wording accepts a null leaf and strips an unknown key', () => {
    const parsed = schemas.wording.parse({
      form: { back: null, nonsense: 'ignored' },
      bogus: true,
    });
    expect(parsed.form?.back ?? null).toBeNull();
    expect('bogus' in parsed).toBe(false);
    expect('nonsense' in (parsed.form ?? {})).toBe(false);
  });

  it('formPage keeps its display blocks in place among its fields', () => {
    const page = schemas.formPage.parse({
      title: 'Basics',
      elements: [
        { kind: 'heading', text: 'Summary' },
        { kind: 'field', name: 'date' },
        { kind: 'image', src: 'https://example.test/a.png', alt: 'A' },
        { kind: 'body', slot: 'total' },
      ],
    });
    expect(page.elements.map((element) => element.kind)).toEqual([
      'heading',
      'field',
      'image',
      'body',
    ]);
    expect(page.elements[0]).toMatchObject({ kind: 'heading', text: 'Summary' });
    expect(page.elements[1]).toEqual({ kind: 'field', name: 'date' });
  });

  it('formPage carries a review kind', () => {
    const page = schemas.formPage.parse({
      title: 'Review',
      elements: [{ kind: 'heading', text: 'Summary' }],
      kind: 'review',
    });
    expect(page.kind).toBe('review');
  });

  it('formPage refuses an unknown key (the contract model forbids extras)', () => {
    expect(() => schemas.formPage.parse({ title: 'Basics', elements: [], extra: 1 })).toThrow();
  });

  it('formPage rejects a missing title, an unknown element kind or a non-string field name', () => {
    const elements = [{ kind: 'field', name: 'date' }];
    expect(() => schemas.formPage.parse({ elements })).toThrow();
    expect(() =>
      schemas.formPage.parse({ title: 'Basics', elements: [{ kind: 'divider' }] }),
    ).toThrow();
    expect(() =>
      schemas.formPage.parse({ title: 'Basics', elements: [{ kind: 'field', name: 7 }] }),
    ).toThrow();
  });

  it('formReactions defaults every member so a partial declaration parses', () => {
    expect(schemas.formReactions.parse({})).toEqual({
      field_changed: [],
      page_advanced: [],
      submitted: false,
      choices: [],
    });
    const parsed = schemas.formReactions.parse({ field_changed: ['plan'], submitted: true });
    expect(parsed.field_changed).toEqual(['plan']);
    expect(parsed.submitted).toBe(true);
  });

  it('formUpdate defaults each part so a reaction may return only one of them', () => {
    expect(schemas.formUpdate.parse({})).toEqual({
      values: {},
      options: {},
      errors: {},
      display: {},
    });
    const parsed = schemas.formUpdate.parse({
      values: { seats: 3 },
      options: { plan: [{ value: 'pro' }] },
      errors: { note: 'nope' },
      display: { total: '$30' },
    });
    expect(parsed.values).toEqual({ seats: 3 });
    expect(parsed.options.plan?.[0]).toMatchObject({ value: 'pro' });
    expect(parsed.errors.note).toBe('nope');
    expect(parsed.display.total).toBe('$30');
  });
});

describe('interactionsPage schema — the paged pending inbox', () => {
  const item = {
    interaction_id: 'q1',
    group_id: 'g1',
    answer_format: 'text',
    question: 'Approve?',
    created_at: '2026-07-04T00:00:00Z',
    timeout_at: '2026-07-04T00:05:00Z',
    sensitive: false,
    format_payload: null,
  };

  it('parses a page window: items plus total/page_size/next_cursor/truncated', () => {
    const parsed = schemas.interactionsPage.parse({
      items: [item],
      total: 3,
      page_size: 50,
      next_cursor: 'c1',
      truncated: false,
    });
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]?.interaction_id).toBe('q1');
    expect(parsed.total).toBe(3);
    expect(parsed.next_cursor).toBe('c1');
    expect(parsed.truncated).toBe(false);
  });

  it('parses a page whose item carries a malformed block and a malformed media item', () => {
    const bad = { ...item, format_payload: { wording: 'x' }, media: [{ kind: 'sticker' }] };
    const parsed = schemas.interactionsPage.parse({
      items: [bad, item],
      total: 2,
      page_size: 50,
      next_cursor: null,
      truncated: false,
    });
    expect(parsed.items.map((each) => each.wording?.malformed ?? null)).toEqual([true, null]);
    expect(parsed.items[0]?.media?.[0]?.malformed).toBe(true);
  });

  it('accepts a null next_cursor on the last page', () => {
    const parsed = schemas.interactionsPage.parse({
      items: [],
      total: 0,
      page_size: 50,
      next_cursor: null,
      truncated: false,
    });
    expect(parsed.next_cursor).toBeNull();
  });

  it('rejects a page missing a window field', () => {
    expect(() =>
      schemas.interactionsPage.parse({ items: [], total: 0, page_size: 50, truncated: false }),
    ).toThrow();
  });
});

describe('channels schema', () => {
  it('accepts an empty and a populated catalog', () => {
    expect(schemas.channels.parse({ channels: [] }).channels).toEqual([]);
    expect(
      schemas.channels.parse({
        channels: [{ name: 'telegram', connector_id: null, identity_hint: null }],
      }).channels,
    ).toEqual([{ name: 'telegram', connector_id: null, identity_hint: null }]);
  });

  it('rejects an entry that does not say whether the channel has a connector', () => {
    expect(() =>
      schemas.channels.parse({ channels: [{ name: 'telegram', identity_hint: null }] }),
    ).toThrow();
  });

  it('rejects a non-array / non-string member', () => {
    expect(() => schemas.channels.parse({ channels: 'telegram' })).toThrow();
    expect(() => schemas.channels.parse({ channels: ['telegram'] })).toThrow();
  });
});

describe('notifications schema', () => {
  const record = {
    id: 'n1',
    message: 'Backup completed',
    recipient: 'ops',
    created_at: '2026-07-11T00:00:00Z',
  };

  it('accepts a record with a string or null recipient', () => {
    expect(schemas.notifications.parse({ notifications: [record] }).notifications[0]?.id).toBe(
      'n1',
    );
    expect(
      schemas.notifications.parse({ notifications: [{ ...record, recipient: null }] })
        .notifications[0]?.recipient,
    ).toBeNull();
  });

  it('accepts an empty feed', () => {
    expect(schemas.notifications.parse({ notifications: [] }).notifications).toEqual([]);
  });

  it('rejects a record missing a required field', () => {
    const { message: _dropped, ...broken } = record;
    expect(() => schemas.notifications.parse({ notifications: [broken] })).toThrow();
  });

  it('parses the reply and link options a notify carried', () => {
    const parsed = schemas.notifications.parse({
      notifications: [
        {
          ...record,
          options: [
            { kind: 'reply', text: 'Acknowledge' },
            { kind: 'link', label: 'Open', url: 'https://example.com' },
          ],
        },
      ],
    });
    expect(parsed.notifications[0]?.options).toHaveLength(2);
  });
});

describe('hookList schema — topic_verifiers', () => {
  it('accepts a response with a populated topic_verifiers map', () => {
    const parsed = schemas.hookList.parse({
      items: [],
      total: 0,
      trigger_auth: {},
      topic_verifiers: {
        'events.created': { verifier: 'hmac-sha256', config: { secret_env: 'EVENTS_SECRET' } },
      },
    });
    expect(parsed.topic_verifiers['events.created']?.verifier).toBe('hmac-sha256');
    expect(parsed.topic_verifiers['events.created']?.config).toEqual({
      secret_env: 'EVENTS_SECRET',
    });
  });

  it('rejects a response without its topic_verifiers map', () => {
    expect(() => schemas.hookList.parse({ items: [], total: 0, trigger_auth: {} })).toThrow();
  });
});

describe('toolMediaResult schema — direct-run media wire object', () => {
  const image = {
    type: 'image',
    data: 'iVBORw0KGgo=',
    mimeType: 'image/png',
  };

  it('accepts an image content object with an image/* mime', () => {
    const parsed = schemas.toolMediaResult.parse(image);
    expect(parsed.type).toBe('image');
    expect(parsed.mimeType).toBe('image/png');
  });

  it('accepts an audio content object with an audio/* mime', () => {
    const parsed = schemas.toolMediaResult.parse({
      type: 'audio',
      data: 'SUQzBA==',
      mimeType: 'audio/mpeg',
    });
    expect(parsed.type).toBe('audio');
  });

  it('rejects (loudly) an image block carrying a non-image mime — the security gate', () => {
    expect(() => schemas.toolMediaResult.parse({ ...image, mimeType: 'text/html' })).toThrow();
  });

  it('rejects (loudly) a media block missing its data field — drift is loud', () => {
    expect(() => schemas.toolMediaResult.parse({ type: 'image', mimeType: 'image/png' })).toThrow();
  });

  it('rejects an unknown media type', () => {
    expect(() =>
      schemas.toolMediaResult.parse({ type: 'video', data: 'x', mimeType: 'video/mp4' }),
    ).toThrow();
  });
});

describe('route catalog + public-pin schemas', () => {
  it('parses a route catalog row with its scope mapping + feature-tag join fields', () => {
    const parsed = schemas.authRoutes.parse([
      {
        path: '/a',
        methods: ['GET', 'POST'],
        mapped: 's1',
        tags: ['tools'],
        summary: 'x',
        action: 'read',
        declared_public: false,
        role_reach: 'level',
      },
      {
        path: '/b',
        methods: ['GET'],
        mapped: 'public',
        tags: [],
        summary: '',
        action: 'write',
        declared_public: false,
        role_reach: 'level',
      },
      {
        path: '/c',
        methods: [],
        mapped: null,
        tags: ['backup'],
        summary: 'y',
        action: 'fenced',
        declared_public: false,
        role_reach: 'admin_only',
      },
      {
        path: '/d',
        methods: ['GET'],
        mapped: null,
        tags: ['config'],
        summary: 'z',
        action: 'secret',
        declared_public: false,
        role_reach: 'admin_only',
      },
      {
        path: '/e',
        methods: ['GET'],
        mapped: null,
        tags: [],
        summary: '',
        action: null,
        declared_public: true,
        role_reach: null,
      },
    ]);
    expect(parsed[0]?.mapped).toBe('s1');
    expect(parsed[1]?.mapped).toBe('public');
    expect(parsed[2]?.mapped).toBeNull();
    expect(parsed[0]?.methods).toEqual(['GET', 'POST']);
    // The join fields the Roles grant editor reads: the feature tags + the action class.
    expect(parsed[0]?.tags).toEqual(['tools']);
    expect(parsed[0]?.action).toBe('read');
    expect(parsed[2]?.action).toBe('fenced');
    expect(parsed[3]?.action).toBe('secret');
    // The server's role reach: what opens the route for a non-admin role.
    expect(parsed[0]?.role_reach).toBe('level');
    expect(parsed[2]?.role_reach).toBe('admin_only');
    // An unregistered/ungated path carries no metadata: empty tags, null action and reach.
    expect(parsed[4]?.action).toBeNull();
    expect(parsed[4]?.role_reach).toBeNull();
    // A route its registration declares public is marked so the mapper never offers it.
    expect(parsed[4]?.declared_public).toBe(true);
    expect(parsed[0]?.declared_public).toBe(false);
  });

  it('rejects (loudly) a route row that does not say whether it is declared public', () => {
    expect(() =>
      schemas.authRoutes.parse([
        { path: '/a', methods: ['GET'], mapped: null, tags: [], summary: '', action: 'read' },
      ]),
    ).toThrow();
  });

  it('rejects (loudly) a route row whose mapped is a non-string, non-null value', () => {
    expect(() =>
      schemas.authRoutes.parse([
        {
          path: '/a',
          methods: ['GET'],
          mapped: 5,
          tags: [],
          summary: '',
          action: 'read',
          declared_public: false,
          role_reach: 'level',
        },
      ]),
    ).toThrow();
  });

  it('rejects (loudly) a route row whose action is outside the known class set', () => {
    expect(() =>
      schemas.authRoutes.parse([
        {
          path: '/a',
          methods: ['GET'],
          mapped: null,
          tags: [],
          summary: '',
          action: 'destructive',
          declared_public: false,
          role_reach: 'level',
        },
      ]),
    ).toThrow();
  });

  it('names the four role reaches and rejects (loudly) a row whose reach is outside them', () => {
    expect(schemas.routeRoleReach.options).toEqual([
      'level',
      'self_service',
      'admin_only',
      'public',
    ]);
    expect(() =>
      schemas.authRoutes.parse([
        {
          path: '/a',
          methods: ['GET'],
          mapped: null,
          tags: [],
          summary: '',
          action: 'read',
          declared_public: false,
          role_reach: 'grantable',
        },
      ]),
    ).toThrow();
  });

  it('parses the public-routes list and the pin/unpin results', () => {
    expect(schemas.publicRoutes.parse(['/x', '/y'])).toEqual(['/x', '/y']);
    const pinned = { url: '/x', emptied_scope: 'scope_1', rewritten_keys: 1 };
    expect(schemas.pinPublicResult.parse(pinned)).toEqual(pinned);
    expect(schemas.unpinPublicResult.parse({ url: '/x' })).toEqual({ url: '/x' });
  });
});

describe('mcpStatus schema — failed-mount detail fields', () => {
  const failure = {
    title: 'srv',
    status: 'unavailable',
    category: 'auth',
    message: 'invalid token',
  };

  it('parses a failed entry carrying the category, message and http_status detail', () => {
    const parsed = schemas.mcpStatus.parse({
      bound: { ok: ['a', 'b'] },
      failed: [{ ...failure, http_status: 401 }],
      health: {},
      skipped: {},
      custom_connectors: {},
    });
    expect(parsed.failed[0]?.category).toBe('auth');
    expect(parsed.failed[0]?.message).toBe('invalid token');
    expect(parsed.failed[0]?.http_status).toBe(401);
  });

  it.each(['auth', 'unreachable', 'error'])('accepts the %s category word', (category) => {
    const parsed = schemas.mcpStatus.parse({
      bound: {},
      failed: [{ ...failure, category, http_status: null }],
      health: {},
      skipped: {},
      custom_connectors: {},
    });
    expect(parsed.failed[0]?.category).toBe(category);
  });

  it('accepts a null http_status for a pure transport failure', () => {
    const parsed = schemas.mcpStatus.parse({
      bound: {},
      failed: [{ ...failure, category: 'unreachable', http_status: null }],
      health: {},
      skipped: {},
      custom_connectors: {},
    });
    expect(parsed.failed[0]?.http_status).toBeNull();
  });

  it('carries each server health record', () => {
    const parsed = schemas.mcpStatus.parse({
      bound: {},
      failed: [],
      health: {
        srv: {
          consecutive_failures: 2,
          failing_since: '2026-07-04T00:00:00Z',
          last_error: { category: 'auth' },
          last_success: null,
        },
      },
      skipped: {},
      custom_connectors: {},
    });
    expect(parsed.health.srv?.consecutive_failures).toBe(2);
  });

  it('carries the tools each bind skipped, with the reason', () => {
    const skipped = {
      srv: [
        { name: 'srv__draw', reason: 'unusable_schema' },
        { name: 'srv__long', reason: 'srv__long is longer than 64 characters' },
      ],
    };
    const parsed = schemas.mcpStatus.parse({
      bound: {},
      failed: [],
      health: {},
      skipped,
      custom_connectors: {},
    });
    expect(parsed.skipped).toEqual(skipped);
  });

  it("carries a custom connector's names under its server's title", () => {
    const custom_connectors = {
      team_notes: { display_name: 'Team notes', owner_display_name: 'Alice' },
    };
    const parsed = schemas.mcpStatus.parse({
      bound: { team_notes: ['find'] },
      failed: [],
      health: {},
      skipped: {},
      custom_connectors,
    });
    expect(parsed.custom_connectors).toEqual(custom_connectors);
  });

  it('rejects (loudly) a snapshot without its skipped tools', () => {
    expect(() =>
      schemas.mcpStatus.parse({ bound: {}, failed: [], health: {}, custom_connectors: {} }),
    ).toThrow();
  });

  it('rejects (loudly) a failed entry without its detail fields or with a non-string category', () => {
    expect(() =>
      schemas.mcpStatus.parse({
        bound: {},
        failed: [{ title: 'srv', status: 'x' }],
        health: {},
        skipped: {},
        custom_connectors: {},
      }),
    ).toThrow();
    expect(() =>
      schemas.mcpStatus.parse({
        bound: {},
        failed: [{ ...failure, category: 7, http_status: null }],
        health: {},
        skipped: {},
        custom_connectors: {},
      }),
    ).toThrow();
  });
});

describe('configMode schema — read_only default', () => {
  it('parses the REAL skeleton response (config_mode only) and defaults read_only to false', () => {
    // This is EXACTLY what `GET /api/config/mode` (routers/config.py:read_mode)
    // returns: `{ config_mode }` with no read_only. Requiring read_only would make
    // every real getConfigMode() throw ApiSchemaError — this pins that it does not.
    const parsed = schemas.configMode.parse({ config_mode: 'file' });
    expect(parsed.config_mode).toBe('file');
    expect(parsed.read_only).toBe(false);
  });

  it('honors an explicit read_only: true when a deployment opts in', () => {
    const parsed = schemas.configMode.parse({ config_mode: 'kubernetes', read_only: true });
    expect(parsed.read_only).toBe(true);
  });

  it('rejects (loudly) a non-boolean read_only', () => {
    expect(() => schemas.configMode.parse({ config_mode: 'file', read_only: 'yes' })).toThrow();
  });

  it('rejects (loudly) a response missing config_mode', () => {
    // config_mode is the one required field; only read_only is tolerated-absent. A
    // payload without config_mode is a real backend drift and must throw, not default.
    expect(() => schemas.configMode.parse({ read_only: false })).toThrow();
  });
});

describe('presetRenamed schema', () => {
  it('accepts the re-keyed record identity', () => {
    const parsed = schemas.presetRenamed.parse({
      name: 'london_weather',
      renamed_from: 'paris_weather',
      active_version: 3,
      fanout: { mode: 'local-only', note: 'only this worker reloaded' },
    });
    expect(parsed).toMatchObject({
      name: 'london_weather',
      renamed_from: 'paris_weather',
      active_version: 3,
    });
  });

  it('rejects a payload missing a required field or with a wrong type (no silent coerce)', () => {
    expect(() => schemas.presetRenamed.parse({ name: 'x', renamed_from: 'y' })).toThrow();
    expect(() =>
      schemas.presetRenamed.parse({ name: 'x', renamed_from: 'y', active_version: '3' }),
    ).toThrow();
  });
});

describe('conversation record schema — origin', () => {
  const base = {
    message_id: 'm1',
    route_name: 'chat',
    door: 'channel',
    thread_id: 'svc-chat/u1',
    client_address: 'u1',
    caller_principal: null,
    inbound_text: 'where is my request',
    inbound_attachments: null,
    answer_status: 'answered',
    answer: 'It completes tomorrow.',
    successor_id: null,
    delivery_status: 'delivered',
    created_at: 1_800_000_000,
    updated_at: 1_800_000_001,
  };

  it('rejects a record that omits origin (no silent default)', () => {
    expect(() => schemas.conversationMessage.parse(base)).toThrow();
  });

  it('carries an operator origin through', () => {
    const parsed = schemas.conversationMessage.parse({
      ...base,
      origin: 'operator',
      inbound_text: '',
      answer: 'On it — checking now.',
    });
    expect(parsed.origin).toBe('operator');
  });

  it('rejects an unknown origin (no silent coerce)', () => {
    expect(() => schemas.conversationMessage.parse({ ...base, origin: 'robot' })).toThrow();
  });
});

describe('conversation thread mode schema', () => {
  it('parses a thread-owned agent mode', () => {
    const state = { thread_id: 'svc-chat/u1', mode: 'agent', source: 'thread' };
    expect(schemas.conversationThreadModeState.parse(state)).toEqual(state);
  });

  it('parses a route-inherited manual mode', () => {
    const state = { thread_id: 'svc-chat/u1', mode: 'manual', source: 'route' };
    expect(schemas.conversationThreadModeState.parse(state)).toEqual(state);
  });

  it('rejects a mode read that does not name its conversation', () => {
    expect(() =>
      schemas.conversationThreadModeState.parse({ mode: 'agent', source: 'thread' }),
    ).toThrow();
  });

  it('rejects an unknown mode or source', () => {
    const state = { thread_id: 'svc-chat/u1', mode: 'agent', source: 'thread' };
    expect(() => schemas.conversationThreadModeState.parse({ ...state, mode: 'both' })).toThrow();
    expect(() =>
      schemas.conversationThreadModeState.parse({ ...state, source: 'nowhere' }),
    ).toThrow();
  });
});

describe('conversation thread message-sent schema', () => {
  it('parses the write receipt', () => {
    expect(
      schemas.conversationThreadMessageSent.parse({ message_id: 'm9', thread_id: 'svc-chat/u1' }),
    ).toEqual({ message_id: 'm9', thread_id: 'svc-chat/u1' });
  });

  it('rejects a receipt missing its message id', () => {
    expect(() =>
      schemas.conversationThreadMessageSent.parse({ thread_id: 'svc-chat/u1' }),
    ).toThrow();
  });
});

describe('conversation message-reacted schema', () => {
  it('parses the reply', () => {
    expect(schemas.conversationMessageReacted.parse({ reacted: true })).toEqual({ reacted: true });
  });

  it('rejects a reply missing its verdict', () => {
    expect(() => schemas.conversationMessageReacted.parse({})).toThrow();
  });
});

describe('run row schema — one runs-index row', () => {
  it('parses a facts-only row, defaulting what a whole read alone carries', () => {
    const parsed = schemas.run.parse({
      kind: 'turn',
      door: 'api:sessions',
      outcome: 'running',
      startedAt: '2026-07-11T00:00:00Z',
    });
    expect(parsed).toMatchObject({ kind: 'turn', tool: null, endedAt: null, costUsd: null });
  });

  it('refuses a row of an unknown kind', () => {
    expect(() =>
      schemas.run.parse({
        kind: 'agent-run',
        door: 'api:tools',
        outcome: 'success',
        startedAt: '2026-07-11T00:00:00Z',
      }),
    ).toThrow();
  });
});

describe('templatedText schema — one-source guard and strict keys', () => {
  it('accepts an inline content source', () => {
    expect(schemas.templatedText.parse({ content: '.x' })).toEqual({ content: '.x' });
  });

  it('accepts a stored template id source', () => {
    expect(schemas.templatedText.parse({ id: 'tmpl_a' })).toEqual({ id: 'tmpl_a' });
  });

  it('carries kwargs alongside either source', () => {
    expect(schemas.templatedText.parse({ content: '.x', kwargs: { n: 1 } })).toEqual({
      content: '.x',
      kwargs: { n: 1 },
    });
    expect(schemas.templatedText.parse({ id: 'tmpl_a', kwargs: { n: 1 } })).toEqual({
      id: 'tmpl_a',
      kwargs: { n: 1 },
    });
  });

  it('rejects both sources at once (the exactly-one refine)', () => {
    expect(() => schemas.templatedText.parse({ content: '.x', id: 'tmpl_a' })).toThrow();
  });

  it('rejects neither source (the exactly-one refine)', () => {
    expect(() => schemas.templatedText.parse({ kwargs: { n: 1 } })).toThrow();
  });

  it('rejects an unknown key (the .strict() guard)', () => {
    expect(() => schemas.templatedText.parse({ content: '.x', extra: true })).toThrow();
  });

  it('rejects a null source (a source is a string or absent, never null)', () => {
    expect(() => schemas.templatedText.parse({ content: null })).toThrow();
    expect(() => schemas.templatedText.parse({ id: null })).toThrow();
  });
});

describe('requiredTemplatedText schema — a non-empty source is mandatory', () => {
  it('accepts a non-empty inline content and a non-empty stored id', () => {
    expect(schemas.requiredTemplatedText.parse({ content: '.x' })).toEqual({ content: '.x' });
    expect(schemas.requiredTemplatedText.parse({ id: 'tmpl_a' })).toEqual({ id: 'tmpl_a' });
  });

  it('rejects an empty content and an empty id that templatedText would allow', () => {
    expect(schemas.templatedText.parse({ content: '' })).toEqual({ content: '' });
    expect(() => schemas.requiredTemplatedText.parse({ content: '' })).toThrow();
    expect(() => schemas.requiredTemplatedText.parse({ id: '' })).toThrow();
  });

  it('rejects both sources, neither source, and an unknown key (inherited guards)', () => {
    expect(() => schemas.requiredTemplatedText.parse({ content: '.x', id: 'tmpl_a' })).toThrow();
    expect(() => schemas.requiredTemplatedText.parse({ kwargs: { n: 1 } })).toThrow();
    expect(() => schemas.requiredTemplatedText.parse({ content: '.x', extra: true })).toThrow();
  });
});

describe('the visit outcome a resume_parked / cancel_parked tool returns', () => {
  it('accepts a visit outcome, defaulting cancelled/asks and tolerating an absent result', () => {
    const parsed = schemas.visitOutcome.parse({ action: 'resumed', kind: 'parked' });
    expect(parsed.cancelled).toEqual([]);
    expect(parsed.asks).toEqual([]);
    expect(parsed.result).toBeUndefined();
  });

  it('carries a final result and the resumed run new asks', () => {
    expect(
      schemas.visitOutcome.parse({ action: 'resumed', kind: 'result', result: { ok: 1 } }).result,
    ).toEqual({
      ok: 1,
    });
    const asks = schemas.visitOutcome.parse({
      action: 'resumed',
      kind: 'asks',
      asks: [{ id: 'i2', status: 'asking', question: 'Next?' }],
    }).asks;
    expect(asks[0]?.id).toBe('i2');
  });

  it('rejects a visit outcome with an unknown kind', () => {
    expect(schemas.visitOutcome.safeParse({ action: 'resumed', kind: 'bogus' }).success).toBe(
      false,
    );
  });
});

describe('a generated enum refuses a value outside the published set', () => {
  it('refuses an unknown upgrade outcome, delivery and route method', () => {
    expect(() =>
      schemas.marketplaceUpgradeAllRow.parse({ ref: 'acme/x', outcome: 'skipped', detail: '' }),
    ).toThrow();
    expect(() => schemas.marketplaceDelivery.parse('wheel')).toThrow();
    expect(() => schemas.routeMethod.parse('HEAD')).toThrow();
  });

  it('accepts the free answer format the hand enum lacked', () => {
    expect(schemas.answerFormat.parse('free')).toBe('free');
  });
});

describe('backupDocument schema — the import door rule a picked file is checked by', () => {
  const exported = { version: 1, created_at: '2026-07-05T00:00:00Z', sections: {}, errors: {} };

  it('accepts the export document and one without the errors map', () => {
    expect(schemas.backupDocument.safeParse(exported).success).toBe(true);
    const { errors: _errors, ...withoutErrors } = exported;
    expect(schemas.backupDocument.safeParse(withoutErrors).success).toBe(true);
  });

  it('refuses a document version the import door refuses', () => {
    expect(schemas.backupDocument.safeParse({ ...exported, version: 2 }).success).toBe(false);
  });
});

describe('conversationMessage schema — the message an inbound quotes', () => {
  const base = {
    message_id: 'm1',
    route_name: 'chat',
    door: 'channel',
    thread_id: 'chat/+1',
    client_address: '+1',
    caller_principal: null,
    origin: 'client',
    inbound_text: 'yes',
    created_at: 1,
    updated_at: 2,
  };

  it('defaults an absent quote to null', () => {
    expect(schemas.conversationMessage.parse(base).inbound_reply_to).toBeNull();
  });

  it.each([
    { message_id: 'wamid.1', status: 'found', text: 'Line one\nline two' },
    { message_id: 'wamid.2', status: 'not_found', text: null },
    { message_id: 'wamid.3', status: 'sensitive', text: null },
    { message_id: 'wamid.4', status: 'no_text', text: null },
  ])('decodes a $status quote', (quote) => {
    expect(
      schemas.conversationMessage.parse({ ...base, inbound_reply_to: quote }).inbound_reply_to,
    ).toEqual(quote);
  });

  it('rejects an unknown status and an unknown key', () => {
    expect(() =>
      schemas.conversationMessage.parse({
        ...base,
        inbound_reply_to: { message_id: 'wamid.1', status: 'deleted', text: null },
      }),
    ).toThrow();
    expect(() =>
      schemas.conversationMessage.parse({
        ...base,
        inbound_reply_to: { message_id: 'wamid.1', status: 'found', text: 'x', extra: 1 },
      }),
    ).toThrow();
  });
});
