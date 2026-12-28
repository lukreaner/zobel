import type { CDPSession } from '@vitest/browser-playwright';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { cdp, commands, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import type { ProfileView, TimelineItemView } from '#src/generated/protocol';

vi.mock('../messages/event-items.svelte.js', () => ({
  useEventItems: () => ({ get: () => undefined }),
}));
vi.mock('#lib/core/context.js', async () => {
  const mock = await import('#lib/core/__mocks__/context.js');
  return { useCoreClient: () => mock.core, provideCoreClient: vi.fn() };
});
vi.mock('#lib/rooms/room-list.svelte.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({ rooms: [] }),
}));
vi.mock('#lib/personas/personas.svelte.js', () => ({
  usePersonaStore: () => ({ personas: [], load: () => Promise.resolve() }),
}));
vi.mock('#lib/rooms/presence.svelte.js', async () => {
  const actual = await vi.importActual<typeof import('#lib/rooms/presence.svelte.js')>(
    '#lib/rooms/presence.svelte.js'
  );
  return { ...actual, usePresenceStore: () => ({ get: () => null, peek: () => null }) };
});

import { core } from '#lib/core/__mocks__/context.js';
import { expectNoA11yViolations, ICONS_HIDDEN_BY_LAYOUT } from '#lib/test-support/a11y.js';
import { setCurrentLanguage } from '#lib/language.svelte.js';
import { preferences, setPreference } from '#lib/settings/preferences.svelte.js';

import TimelineItemHarness from './TimelineItemHarness.test.svelte';
import { TimelineEventIndex } from './timeline-event-index';
import { withRowFields } from '#lib/features/room/timeline/row-fixtures.js';

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateColorScheme: (scheme: 'light' | 'dark') => Promise<void>;
    emulateReducedMotion: (motion: 'reduce' | 'no-preference') => Promise<void>;
  }
}

afterEach(async () => {
  document.body.removeAttribute('style');
  await commands.emulateColorScheme('light');
  await page.viewport(414, 800);
  setPreference('replyPreviewStyle', 'connected');
});

const profile: ProfileView = {
  user_id: '@alice:example.test',
  display_name: 'Alice',
  avatar_url: null,
  real_name: 'Alice',
  real_avatar_url: null,
  bio: null,
  hero_color: null,
  hero_brightness: null,
  banner_url: null,
  status: null,
  pronouns: [],
  timezone: null,
  name_color_light: '#b0306a',
  name_color_dark: '#f09ac0',
  animal: null,
  extra: [],
  supporter_awards: null,
  legacy_fields: [],
};

function message(id: string, sender: string, senderName: string): TimelineItemView {
  return withRowFields({
    id,
    event_id: `$${id}:example.test`,
    transaction_id: null,
    send_state: null,
    sender,
    sender_name: senderName,
    sender_avatar: null,
    timestamp: 0,
    content: {
      kind: 'message',
      body: `Message from ${senderName}`,
      html: `Message from ${senderName}`,
      msgtype: 'text',
      edited: false,
      jumbo: null,
    },
    in_reply_to: null,
    thread_root: null,
    thread_summary: null,
    reactions: [],
    is_own: false,
    read_by: [],
    read_timestamps: {},
    per_message_profile: null,
    bundled_link_previews: [],
    link_previews_removed: null,
    shared_by: null,
    redacted_on_ban: null,
    mention: 'none',
    forwarded: null,
    forum_title: null,
    shield: null,
  });
}

function replyToAlice(id: string, sender: string, senderName: string): TimelineItemView {
  return {
    ...message(id, sender, senderName),
    in_reply_to: {
      event_id: '$general-1:example.test',
      sender: '@alice:example.test',
      sender_mentioned: false,
      sender_name: 'Alice',
      body: 'General message 1',
      fallback: null,
      emotes: [],
    },
  };
}

function mountItem(
  item: TimelineItemView,
  layout: 'modern' | 'compact' | 'bubble' = 'modern',
  extra: Record<string, unknown> = {}
) {
  core.profile.mockImplementation((userId: string) =>
    userId === profile.user_id ? profile : { ...profile, user_id: userId }
  );
  return render(TimelineItemHarness, {
    core,
    item: { item, collapsed: false, layout, ...extra },
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`a reply names its sender in the colour of their messages on the ${scheme} theme`, async () => {
    await commands.emulateColorScheme(scheme);
    await mountItem(message('alice-says', '@alice:example.test', 'Alice'));
    await mountItem(replyToAlice('reply-to-alice', '@e2e:example.test', 'E2E User'));

    await expect
      .poll(() =>
        document.querySelector('.reply-preview .reply-name, .reply-connected .reply-name')
      )
      .toHaveClass('tinted');
    const reply = document.querySelector('.reply-name');
    const header = document.querySelector('.sender-identity-name.tinted');
    if (!reply || !header) throw new Error('the reply or the header is not rendered');
    expect(getComputedStyle(reply).color).toBe(getComputedStyle(header).color);
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`a pinned message names its sender in the colour of their messages on the ${scheme} theme`, async () => {
    await commands.emulateColorScheme(scheme);
    const pinned = message('alice-pinned', '@alice:example.test', 'Alice');
    await mountItem(pinned);
    await mountItem(
      withRowFields({
        ...message('pin-event', '@e2e:example.test', 'E2E User'),
        content: {
          kind: 'state_event',
          event_type: 'm.room.pinned_events',
          state_key: '',
          content: null,
          prev_content: null,
          change: { kind: 'pinned_events', added: [pinned.event_id ?? ''], removed: [], total: 1 },
        },
      }),
      'modern',
      { events: new TimelineEventIndex([pinned], []) }
    );

    await expect
      .poll(() => document.querySelector('.target-preview .target-name'))
      .toHaveClass('tinted');
    const target = document.querySelector('.target-preview .target-name');
    const header = document.querySelector('.sender-identity-name.tinted:not(.target-name)');
    if (!target || !header) throw new Error('the pinned target or the header is not rendered');
    expect(getComputedStyle(target).color).toBe(getComputedStyle(header).color);
  });
}

test('a message that fills its line without wrapping keeps a one-line row on mobile', async () => {
  await page.viewport(390, 844);
  document.body.style.width = '390px';
  const measure = async (text: string) => {
    const item = message('fill-line', '@alice:example.test', 'Alice');
    if (item.content.kind !== 'message') throw new Error('expected a message');
    item.content.body = text;
    item.content.html = text;
    const screen = await mountItem(item);
    await document.fonts.ready;
    const row = document.querySelector('.message');
    const body = row?.querySelector('.formatted-body');
    if (!row || !body) throw new Error('the message row is not rendered');
    const range = document.createRange();
    range.selectNodeContents(body);
    const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    const height = Math.round(row.getBoundingClientRect().height);
    await screen.unmount();
    return { lines, height };
  };

  const oneLine = (await measure('word')).height;
  for (let length = 20; length <= 70; length += 1) {
    const { lines, height } = await measure('word '.repeat(20).slice(0, length).trim());
    if (lines === 1) expect(height, `a ${String(length)}-character message`).toBe(oneLine);
  }
});

test('a compact connected reply keeps its connector clear of the name gutter', async () => {
  setPreference('replyPreviewStyle', 'connected');
  await mountItem(replyToAlice('compact-reply', '@bob:example.test', 'Bob'), 'compact');

  const row = document.querySelector('.message');
  const gutter = row?.querySelector('.compact-gutter');
  const reply = row?.querySelector('.reply-connected');
  if (!gutter || !reply) throw new Error('missing compact reply parts');
  const connectorLeft =
    reply.getBoundingClientRect().left + parseFloat(getComputedStyle(reply, '::before').left);
  expect(connectorLeft).toBeGreaterThanOrEqual(gutter.getBoundingClientRect().right);
});

for (const dir of ['ltr', 'rtl'] as const) {
  test(`a connected reply centres its connector on the avatar in ${dir}`, async () => {
    document.documentElement.dir = dir;
    onTestFinished(() => {
      document.documentElement.removeAttribute('dir');
    });
    setPreference('replyPreviewStyle', 'connected');
    await mountItem(replyToAlice('centred-reply', '@bob:example.test', 'Bob'));

    const reply = document.querySelector('.reply-connected');
    const avatar = document.querySelector(
      '.message > .sender-avatar-button, .message > .message-avatar'
    );
    if (!reply || !avatar) throw new Error('missing connected reply parts');
    const box = reply.getBoundingClientRect();
    const line = getComputedStyle(reply, '::before');
    const stroke =
      dir === 'rtl'
        ? box.right - parseFloat(line.right) - parseFloat(line.borderRightWidth) / 2
        : box.left + parseFloat(line.left) + parseFloat(line.borderLeftWidth) / 2;
    const face = avatar.getBoundingClientRect();
    expect(Math.abs(stroke - (face.left + face.right) / 2)).toBeLessThanOrEqual(0.5);
    expect(dir === 'rtl' ? line.borderTopRightRadius : line.borderTopLeftRadius).not.toBe('0px');
  });
}

test('a compact reply preview keeps the name gutter level with the message body', async () => {
  setPreference('replyPreviewStyle', 'compact');
  await mountItem(replyToAlice('compact-reply-name', '@bob:example.test', 'Bob'), 'compact');

  const row = document.querySelector('.message');
  const gutter = row?.querySelector('.compact-gutter');
  const body = row?.querySelector('.formatted-body');
  if (!gutter || !body) throw new Error('missing compact reply parts');
  expect(gutter.getBoundingClientRect().top).toBe(body.getBoundingClientRect().top);
});

test.each([
  ['preserves short multiline quotes', 'First line\nSecond line', 2],
  ['clamps explicit lines', 'One\nTwo\nThree\nFour\nFive\nSix', 5],
  ['clamps wrapped lines', 'A long reply with no explicit line breaks. '.repeat(20), 5],
] as const)('an expanded reply %s', async (_description, text, lines) => {
  setPreference('replyPreviewStyle', 'expanded');
  const item = replyToAlice('expanded-reply', '@bob:example.test', 'Bob');
  if (!item.in_reply_to) throw new Error('Missing reply target');
  item.in_reply_to.body = text;
  await mountItem(item);
  await document.fonts.ready;

  const body = document.querySelector('.reply-expanded .reply-body');
  if (!body) throw new Error('Missing reply text');
  const lineHeight = Number.parseFloat(getComputedStyle(body).lineHeight);
  expect(Math.abs(body.getBoundingClientRect().height - lineHeight * lines)).toBeLessThan(1);
});

test('a mobile connected reply aligns its preview text with the sender name', async () => {
  await page.viewport(390, 844);
  setPreference('replyPreviewStyle', 'connected');
  await mountItem(replyToAlice('aligned-reply', '@bob:example.test', 'Bob'));
  await document.fonts.ready;

  const reply = document.querySelector('.reply-connected');
  const name = reply?.querySelector('.reply-name');
  const body = reply?.querySelector('.reply-body');
  if (!name || !body) throw new Error('Missing reply text');
  const range = document.createRange();
  range.selectNodeContents(name);
  const nameTop = range.getBoundingClientRect().top;
  range.selectNodeContents(body);
  expect(Math.abs(nameTop - range.getBoundingClientRect().top)).toBeLessThanOrEqual(1);
});

test('a connected reply dims its text without filtering inline images', async () => {
  setPreference('replyPreviewStyle', 'connected');
  await mountItem(replyToAlice('undimmed-reply', '@bob:example.test', 'Bob'));

  const body = document.querySelector('.reply-connected .reply-body');
  if (!body) throw new Error('Missing reply text');
  expect(getComputedStyle(body).filter).toBe('none');
});

async function parkPointer(): Promise<void> {
  const spot = document.createElement('div');
  Object.assign(spot.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '8px',
    height: '8px',
  });
  document.body.append(spot);
  await userEvent.hover(spot);
  spot.remove();
}

async function widePng(): Promise<Uint8Array<ArrayBuffer>> {
  const canvas = new OffscreenCanvas(600, 40);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas context');
  context.fillStyle = '#3366cc';
  context.fillRect(0, 0, 600, 40);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await blob.arrayBuffer());
}

function layers(root: Element): number[][] {
  const frame = root.getBoundingClientRect();
  return [...root.querySelectorAll('.media-image')].map((layer) => {
    const box = layer.getBoundingClientRect();
    return [
      box.left - frame.left,
      box.top - frame.top,
      box.width - frame.width,
      box.height - frame.height,
    ].map(Math.round);
  });
}

test('an avatar picture fills its frame exactly, however wide the image', async () => {
  await parkPointer();
  Object.assign(core, { fetchMedia: vi.fn().mockResolvedValue(await widePng()) });
  await mountItem({
    ...message('wide', '@alice:example.test', 'Alice'),
    sender_avatar: 'mxc://example.test/wide-avatar',
  });

  await expect.poll(() => document.querySelector('.avatar-root img')).not.toBeNull();
  const frame = document.querySelector('.avatar-root:has(img)');
  if (!frame) throw new Error('the avatar frame is not rendered');
  expect(layers(frame)).toEqual([[0, 0, 0, 0]]);
});

test('the hover animation stacks over the still picture inside the frame', async () => {
  await parkPointer();
  Object.assign(core, { fetchMedia: vi.fn().mockResolvedValue(await widePng()) });
  await mountItem({
    ...message('hover', '@hover:example.test', 'Hover'),
    sender_avatar: 'mxc://example.test/hover-avatar',
  });

  await expect.poll(() => document.querySelector('.avatar-root img')).not.toBeNull();
  const frame = document.querySelector<HTMLElement>('.avatar-root:has(img)');
  const row = document.querySelector<HTMLElement>('.message');
  if (!frame || !row) throw new Error('the row is not rendered');
  const width = frame.getBoundingClientRect().width;

  await userEvent.hover(row);
  await expect.poll(() => frame.querySelectorAll('.media-image').length).toBe(2);

  expect(frame.getBoundingClientRect().width).toBe(width);
  expect(layers(frame)).toEqual([
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
});

test.each([
  ['ltr', -1],
  ['rtl', 1],
] as const)(
  'a %s swipe slides the row toward the inline start over its action',
  async (dir, sign) => {
    document.documentElement.dir = dir;
    setCurrentLanguage(dir === 'rtl' ? 'ar' : 'en', dir);
    onTestFinished(() => {
      document.documentElement.dir = 'ltr';
      setCurrentLanguage('en', 'ltr');
    });
    await mountItem(message('swipe', '@alice:example.test', 'Alice'), 'modern', {
      onReply: vi.fn(),
    });
    const row = document.querySelector<HTMLElement>('article.message');
    if (!row) throw new Error('the message row is not rendered');
    const before = row.getBoundingClientRect();
    const touch = (type: string, x: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'touches', { value: [{ clientX: x, clientY: 0 }] });
      row.dispatchEvent(event);
    };
    touch('touchstart', 200);
    touch('touchmove', 200 + sign * 40);

    await expect
      .poll(() => sign * (row.getBoundingClientRect().left - before.left))
      .toBeGreaterThan(0);
    const action = row.querySelector('.swipe-action')?.getBoundingClientRect();
    if (!action) throw new Error('the swipe action is not rendered');
    expect(action.left).toBeGreaterThanOrEqual(before.left - 1);
    expect(action.right).toBeLessThanOrEqual(before.right + 1);
  }
);

test('right-clicking the same message again reopens the menu at the pointer', async () => {
  await page.viewport(900, 600);
  const screen = await mountItem(message('menu-2', '@alice:example.test', 'Alice'));
  const row = document.querySelector<HTMLElement>('article.message');
  if (!row) throw new Error('the message row is not rendered');
  const box = row.getBoundingClientRect();
  const menu = () => document.querySelectorAll('.message-menu');
  row.focus();
  await expectNoA11yViolations(document.body, { disableRules: ICONS_HIDDEN_BY_LAYOUT });
  const menuLeft = () => document.querySelector('.message-menu')?.getBoundingClientRect().x ?? 0;

  await userEvent.click(screen.getByRole('article').first(), {
    button: 'right',
    position: { x: 20, y: box.height / 2 },
  });
  await expect.poll(() => menu().length).toBe(1);
  await expectNoA11yViolations(document.body, { disableRules: ICONS_HIDDEN_BY_LAYOUT });
  const first = menuLeft();

  await userEvent.click(screen.getByRole('article').first(), {
    button: 'right',
    position: { x: box.width - 20, y: box.height / 2 },
  });
  await expect.poll(menuLeft).toBeGreaterThan(first + 100);
  expect(menu()).toHaveLength(1);
});

test('a hover action still fires when the row loses hover and focus mid-press', async () => {
  await page.viewport(1280, 700);
  document.body.style.paddingTop = '120px';
  const onReply = vi.fn();
  await mountItem(message('menu-2', '@alice:example.test', 'Alice'), 'modern', {
    onReply,
  });
  const row = document.querySelector<HTMLElement>('article.message');
  if (!row) throw new Error('the message row is not rendered');
  await userEvent.hover(row);
  const button = row.querySelector<HTMLElement>('.message-actions .message-action-button');
  if (!button) throw new Error('the reply action is not rendered');
  await userEvent.hover(button);
  button.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      pointerType: 'mouse',
      isPrimary: true,
      buttons: 1,
    })
  );
  button.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
  row.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse', buttons: 1 }));
  button.dispatchEvent(
    new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse', isPrimary: true })
  );
  button.click();

  await expect.poll(() => onReply.mock.calls.length).toBe(1);
});

function galleryItem(id: string, items: { filename: string; width: number; height: number }[]) {
  return withRowFields({
    ...message(id, '@alice:example.test', 'Alice'),
    content: {
      kind: 'gallery',
      body: '',
      html: '',
      items: items.map(({ filename, width, height }) => ({
        kind: 'image',
        filename,
        caption: null,
        source: JSON.stringify({ Plain: 'mxc://example.test/history-image' }),
        mime: 'image/png',
        width,
        height,
        size: null,
        blurhash: null,
        thumbnail: null,
        spoiler: null,
        alt: null,
      })),
    },
  }) as TimelineItemView;
}

for (const [name, width] of [
  ['desktop', 1280],
  ['mobile', 390],
] as const) {
  test(`a forwarded gallery keeps its label above the media on ${name}`, async () => {
    await page.viewport(width, 900);
    Object.assign(core, { fetchMedia: vi.fn(widePng) });
    await mountItem({
      ...galleryItem('forwarded', [
        { filename: 'one', width: 800, height: 600 },
        { filename: 'two', width: 800, height: 600 },
      ]),
      forwarded: {
        sender: null,
        content_valid: null,
        room_id: '!random:example.test',
        room_name: null,
        event_id: '$original',
        timestamp: null,
      },
      read_by: ['@bob:example.test'],
    });

    await expect.poll(() => document.querySelector('.gallery img')).not.toBeNull();
    const label = document.querySelector('.forwarded')?.getBoundingClientRect();
    const gallery = document.querySelector('.gallery')?.getBoundingClientRect();
    if (!label || !gallery) throw new Error('forwarded gallery missing');
    expect(gallery.y).toBeGreaterThanOrEqual(label.y + label.height);
  });
}

test('an emote in the bubble layout has no bubble around its text', async () => {
  const emote = message('bubble-emote', '@alice:example.test', 'Alice');
  if (emote.content.kind !== 'message') throw new Error('expected a message');
  emote.content = { ...emote.content, msgtype: 'emote', html: 'waves' };
  await mountItem(emote, 'bubble');

  const body = document.querySelector('.emote .formatted-body');
  if (!body) throw new Error('the emote body is not rendered');
  const style = getComputedStyle(body);
  expect(style.backgroundColor).toBe('rgba(0, 0, 0, 0)');
  expect(style.display).toBe('inline');
});

test('your own action in the bubble layout sits on the right', async () => {
  await page.viewport(1280, 900);
  const poke = withRowFields({
    ...message('bubble-poke', '@e2e:example.test', 'E2E User'),
    content: { kind: 'cute', cute_type: 'poke', body: '👉' },
    is_own: true,
  });
  await mountItem(poke, 'bubble');

  const row = document.querySelector('.state');
  const icon = row?.querySelector('.state-icon');
  const time = row?.querySelector('.state-time');
  if (!row || !icon || !time) throw new Error('the action row is not rendered');
  const bounds = row.getBoundingClientRect();
  expect(icon.getBoundingClientRect().right).toBeCloseTo(bounds.right, 0);
  expect(time.getBoundingClientRect().left).toBeCloseTo(bounds.left, 0);
});

test('an edited message keeps its marker on the body line', async () => {
  await page.viewport(1280, 900);
  const plain = message('marker-plain', '@alice:example.test', 'Alice');
  const edited = message('marker-edited', '@alice:example.test', 'Alice');
  if (edited.content.kind !== 'message') throw new Error('expected a message');
  edited.content = { ...edited.content, edited: true };
  await mountItem(plain);
  await mountItem(edited);

  const heights = [...document.querySelectorAll('article.message')].map(
    (row) => row.getBoundingClientRect().height
  );
  expect(heights).toHaveLength(2);
  expect(heights[1]).toBeCloseTo(heights[0] ?? 0, 0);
  expect(document.querySelectorAll('.edited, [class*="edited"]').length).toBeGreaterThan(0);
});

test.each([
  ['subtext', '<sub data-md="-#">small print</sub>'],
  ['a paragraph', '<p>first</p><p>second</p>'],
])('the edited marker stays on the last line after %s', async (_, html) => {
  await page.viewport(1280, 900);
  const edited = message('marker-block', '@alice:example.test', 'Alice');
  if (edited.content.kind !== 'message') throw new Error('expected a message');
  edited.content = { ...edited.content, html, edited: true };
  await mountItem(edited);

  const last = document.querySelector('.formatted-body > :last-child');
  const marker = document.querySelector('.edited');
  if (!last || !marker) throw new Error('missing the body or the marker');
  expect(marker.getBoundingClientRect().top).toBeLessThan(last.getBoundingClientRect().bottom);
});

test('a long handle in a narrow row gives way to the sender name', async () => {
  await page.viewport(1280, 900);
  document.body.style.width = '320px';
  await mountItem(
    message('narrow-row', '@a-rather-long-handle-for-a-narrow-panel:example.test', 'Alice Lidell')
  );
  await document.fonts.ready;

  const name = document.querySelector('.sender-identity-name');
  const time = document.querySelector('.message-details time');
  if (!name || !time) throw new Error('missing the sender name or the time');
  expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
  expect(time.getBoundingClientRect().right).toBeLessThanOrEqual(320);
});

test('a grouped message shows its time in the avatar gutter when every time is shown', async () => {
  setPreference('showAllTimestamps', true);
  try {
    const screen = await mountItem(message('second', '@alice:example.test', 'Alice'), 'modern', {
      collapsed: true,
    });
    screen.container.style.paddingInline = 'var(--page-gutter)';
    const time = screen.container.querySelector<HTMLElement>('.collapsed-time time');
    const body = screen.container.querySelector<HTMLElement>('.message-main');
    if (!time || !body) throw new Error('Missing grouped message time');

    expect(time.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
    expect(time.getBoundingClientRect().right).toBeLessThanOrEqual(
      body.getBoundingClientRect().left
    );
  } finally {
    setPreference('showAllTimestamps', false);
  }
});

test('right-clicking a message closes the toolbar menu it left open', async () => {
  await page.viewport(900, 600);
  const screen = await mountItem(message('menu-3', '@alice:example.test', 'Alice'));
  const row = document.querySelector<HTMLElement>('article.message');
  if (!row) throw new Error('the message row is not rendered');
  const box = row.getBoundingClientRect();
  const menu = () => document.querySelectorAll('.message-menu');

  await userEvent.hover(row);
  const more = screen.getByRole('button', { name: 'More actions' });
  await userEvent.click(more);
  await expect.poll(() => menu().length).toBe(1);

  await userEvent.click(screen.getByRole('article').first(), {
    button: 'right',
    position: { x: 20, y: box.height / 2 },
  });
  await expect
    .poll(() => document.querySelector('[aria-label="More actions"][aria-expanded="true"]'))
    .toBeNull();
  expect(menu()).toHaveLength(1);
});

test('right-clicking a message closes the reaction picker it left open', async () => {
  await page.viewport(900, 900);
  document.body.style.paddingTop = '560px';
  const screen = await mountItem(message('menu-4', '@alice:example.test', 'Alice'), 'modern', {
    onToggleReaction: vi.fn(),
  });
  const row = document.querySelector<HTMLElement>('article.message');
  if (!row) throw new Error('the message row is not rendered');
  const box = row.getBoundingClientRect();

  await userEvent.hover(row);
  await userEvent.click(screen.getByRole('button', { name: 'Add reaction' }));
  await expect.poll(() => document.querySelector('.reaction-picker')).not.toBeNull();

  await userEvent.click(screen.getByRole('article').first(), {
    button: 'right',
    position: { x: 20, y: box.height / 2 },
  });
  await expect.poll(() => document.querySelector('.message-menu')).not.toBeNull();
  await expect.poll(() => document.querySelector('.reaction-picker')).toBeNull();
});

async function messengerLook() {
  await import('#lib/zobel/messenger-look.css');
  await import('#lib/zobel/glass-look.css');
  await import('#lib/zobel/sable-fixes.css');
  const root = document.documentElement.dataset;
  root.zobelLook = 'messenger';
  root.zobelChat = 'one-to-one';
  root.zobelGlass = 'all';
  onTestFinished(() => {
    delete root.zobelLook;
    delete root.zobelChat;
    delete root.zobelGlass;
    setPreference('showAllTimestamps', false);
  });
  await page.viewport(320, 720);
}

test.each([
  { own: true, width: 1280, html: null, tails: 'off' },
  { own: false, width: 390, html: '<strong>Caption</strong>', tails: 'last' },
])(
  'a separate caption matches the glass of a text bubble (own $own)',
  async ({ own, width, html, tails }) => {
    await messengerLook();
    await page.viewport(width, 800);
    await commands.emulateColorScheme(own ? 'dark' : 'light');
    const root = document.documentElement.dataset;
    root.zobelTails = tails;
    root.zobelFileBubble = 'off';
    onTestFinished(() => {
      delete root.zobelTails;
      delete root.zobelFileBubble;
      delete root.zobelFileCaptionBubble;
    });
    Object.assign(core, { fetchMedia: vi.fn(widePng) });
    const row = (id: string) => ({ ...message(id, profile.user_id, 'Alice'), is_own: own });
    const attachment = {
      source: JSON.stringify({ Plain: 'mxc://example.test/attachment' }),
      caption: 'Caption',
      edited: false,
      html,
      external_url: null,
      size: null,
    };
    const text = await mountItem(row('text'), 'bubble');
    const photo = await mountItem(
      {
        ...row('photo'),
        content: {
          ...attachment,
          kind: 'image',
          filename: 'photo.png',
          alt: null,
          mime: 'image/png',
          width: 600,
          height: 40,
          blurhash: null,
          thumbnail: null,
          spoiler: null,
          animated: false,
        },
      },
      'bubble'
    );
    const file = await mountItem(
      {
        ...row('file'),
        content: { ...attachment, kind: 'file', filename: 'data.zip', mime: 'application/zip' },
      },
      'bubble'
    );
    const paint = (node: Element | null) => {
      if (!node) throw new Error('Missing bubble');
      const { backgroundColor, boxShadow } = getComputedStyle(node);
      return { backgroundColor, boxShadow };
    };
    const body = text.container.querySelector('.formatted-body');
    if (!body) throw new Error('Missing text bubble');
    const bubble = () => paint(body);
    const caption = '.captioned > :is(.body, .formatted-body)';
    const clear = { backgroundColor: 'rgba(0, 0, 0, 0)', boxShadow: 'none' };
    const checkGlass = () => {
      expect(bubble().boxShadow).toContain('inset');
      for (const { container } of [photo, file]) {
        expect(paint(container.querySelector('.content-bubble'))).toEqual(clear);
        const label = container.querySelector(caption);
        if (!label) throw new Error('Missing attachment caption');
        expect(paint(label)).toEqual(bubble());
        expect(getComputedStyle(label).color).toBe(getComputedStyle(body).color);
      }
    };
    checkGlass();
    document.body.style.setProperty('--zobel-glass-bubble-tint', '42');
    const tinted = bubble().backgroundColor;
    expect(tinted).toContain(own ? '/ 0.54' : '/ 0.42');
    document.body.style.setProperty(own ? '--zobel-bubble-own' : '--zobel-bubble-other', '#433080');
    expect(bubble().backgroundColor).not.toBe(tinted);
    checkGlass();
    root.zobelFileBubble = 'on';
    expect(paint(file.container.querySelector('.content-bubble'))).toEqual(bubble());
    expect(paint(file.container.querySelector(caption))).toEqual(clear);
    root.zobelFileCaptionBubble = 'off';
    expect(paint(file.container.querySelector(caption))).toEqual(clear);
    root.zobelGlass = 'bars';
    expect(paint(photo.container.querySelector(caption)).boxShadow).toBe('none');
  }
);

test('a transcript reads the same under your own voice message as under others', async () => {
  await messengerLook();
  const { rememberTranscript } = await import('#lib/zobel/ai/transcripts.svelte.js');
  const paint = async (own: boolean) => {
    const id = own ? 'own-voice' : 'other-voice';
    const item: TimelineItemView = {
      ...message(id, own ? profile.user_id : '@bob:example.test', own ? 'Alice' : 'Bob'),
      is_own: own,
      content: {
        kind: 'audio',
        filename: 'voice.ogg',
        source: JSON.stringify({ Plain: `mxc://example.test/${id}` }),
        caption: null,
        html: null,
        external_url: null,
        mime: 'audio/ogg',
        edited: false,
        voice: true,
        duration_ms: 1500,
        waveform: [1, 2, 3],
        metadata: null,
      },
    };
    rememberTranscript(item.event_id ?? '', {
      text: 'Heard',
      language: null,
      engine: 'api',
      at: Date.now(),
    });
    const { container } = await mountItem(item, 'bubble');
    const card = container.querySelector('.voice-transcript.card');
    const text = card?.querySelector('.transcript-text');
    if (!card || !text) throw new Error('Missing transcript');
    return {
      color: getComputedStyle(text).color,
      align: getComputedStyle(text).textAlign,
      background: getComputedStyle(card).backgroundColor,
    };
  };
  const other = await paint(false);
  expect(await paint(true)).toEqual(other);
  expect(other.align).toBe('start');
  expect(other.background).not.toBe('rgba(0, 0, 0, 0)');
});

test.each([true, false])(
  'a grouped bubble gives the short clock its own line (own %s)',
  async (own) => {
    await messengerLook();
    setPreference('showAllTimestamps', true);
    document.body.style.paddingTop = '80px';
    const item = message('grouped', '@alice:example.test', 'Alice');
    item.is_own = own;
    const { container } = await mountItem(item, 'bubble', { collapsed: true });
    container.style.paddingInline = 'var(--page-gutter)';
    const time = container.querySelector('time');
    const body = container.querySelector('.formatted-body');
    if (!time || !body) throw new Error('Missing grouped message time or text');
    expect(time.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      body.getBoundingClientRect().top
    );
    await userEvent.hover(body);
    const actions = container.querySelector('.message-actions');
    if (!actions) throw new Error('Missing message actions');
    expect(actions.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      time.getBoundingClientRect().top
    );
    expect(time.closest('.message-content')).toBe(body.closest('.message-content'));
  }
);

test('call notice keeps the sender and action in one bubble below its time', async () => {
  await messengerLook();
  const id = '@example-with-a-long-handle:example.org';
  const item = message('call', id, id);
  item.is_own = true;
  if (item.content.kind !== 'message') throw new Error('expected a message');
  item.content.msgtype = 'emote';
  item.content.body = 'started a call';
  item.content.html = 'started a call';
  const { container } = await mountItem(item, 'bubble');
  container.style.paddingInline = 'var(--page-gutter)';
  const time = container.querySelector('time');
  const notice = container.querySelector('.emote.content-bubble');
  const text = notice?.querySelector('.formatted-body');
  if (!time || !notice || !text) throw new Error('Missing call notice');
  expect(notice.textContent).toContain(id);
  const sender = notice.querySelector('.emote-sender');
  if (!sender) throw new Error('Missing sender');
  expect(sender.getBoundingClientRect().height).toBeLessThanOrEqual(
    parseFloat(getComputedStyle(sender).lineHeight) + 1
  );
  expect(time.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    notice.getBoundingClientRect().top
  );
  expect(notice.scrollWidth).toBeLessThanOrEqual(notice.clientWidth + 1);
  expect(getComputedStyle(text).paddingTop).toBe('0px');
});

test('the mobile thread header covers the chat actions while the chat stays mounted', async () => {
  await messengerLook();
  await import('#lib/zobel/motion.css');
  const { RoomTimeline } = await import('#lib/rooms/timeline.svelte.js');
  const { default: ThreadViewHarness } =
    await import('../conversation/ThreadViewHarness.test.svelte');
  const root = message('thread-root', '@alice:example.test', 'Alice');
  const start = vi.spyOn(RoomTimeline.prototype, 'startThread').mockImplementation(function (
    this: InstanceType<typeof RoomTimeline>
  ) {
    this.items = [root];
    this.hasSnapshot = true;
    return Promise.resolve();
  });
  const stop = vi.spyOn(RoomTimeline.prototype, 'stop').mockResolvedValue();
  onTestFinished(() => {
    start.mockRestore();
    stop.mockRestore();
    delete document.documentElement.dataset.zobelMotion;
  });
  const { container } = await render(ThreadViewHarness, {
    panel: {
      roomId: '!room:example.test',
      rootEventId: '$thread-root:example.test',
      roomName: 'Room',
      readOnly: true,
      onClose: () => {},
    },
  });
  const thread = container.querySelector('.thread-view');
  const room = thread?.parentElement;
  const header = thread?.querySelector('.thread-header');
  if (!thread || !room || !header) throw new Error('Missing thread header');
  room.classList.add('room-view');
  room.style.cssText = 'display:flex;position:relative;width:320px;height:660px';
  const chat = document.createElement('div');
  chat.className = 'timeline thread-covered';
  chat.style.cssText = 'position:absolute;inset:0';
  const actions = document.createElement('header');
  actions.className = 'room-header';
  actions.style.height = '56px';
  actions.textContent = 'Room actions';
  const column = document.createElement('div');
  column.className = 'chat-column';
  chat.append(actions, column);
  room.prepend(chat);
  document.documentElement.dataset.zobelMotion = 'on';
  const rect = header.getBoundingClientRect();
  expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
  for (const x of [30, 110, 220, 290]) {
    expect(
      header.contains(document.elementFromPoint(rect.left + x, rect.top + rect.height / 2))
    ).toBe(true);
  }
  expect(Number(getComputedStyle(thread).zIndex)).toBeGreaterThan(
    Number(getComputedStyle(chat).zIndex)
  );
});

test('live effects only play for updates to the mounted message and never copy deleted text', async () => {
  await commands.emulateReducedMotion('no-preference');
  onTestFinished(async () => {
    await commands.emulateReducedMotion('reduce');
    setPreference('liveChatQuality', 'auto');
  });
  setPreference('reducedMotion', false);
  setPreference('zobelMotion', true);
  setPreference('liveChatQuality', 'standard');
  const item = message('live', profile.user_id, 'Alice');
  item.reactions = [{ key: '👍', senders: ['@bob:example.test'] }];
  const { container, rerender } = await mountItem(item, 'bubble');
  const effect = () => container.querySelector('[data-zobel-effect]');
  expect(effect()).toBeNull();
  const update = (next: TimelineItemView) =>
    rerender({ item: { item: next, collapsed: false, layout: 'bubble' } });
  await update({
    ...item,
    reactions: [{ key: '👍', senders: ['@bob:example.test', '@eve:example.test'] }],
  });
  expect(effect()?.getAttribute('aria-hidden')).toBe('true');
  await expect.poll(effect).toBeNull();
  await update(item);
  expect(effect()).toBeNull();
  await update({
    ...item,
    content: {
      kind: 'redacted',
      reason: null,
      redacted_by: null,
      redaction_id: null,
      pruned: false,
    },
    reactions: [],
  });
  expect(effect()?.textContent).toBe('');
  expect(container.textContent).not.toContain('Message from Alice');
  await expect.poll(effect).toBeNull();
  await update({ ...item, id: 'history' });
  expect(effect()).toBeNull();
});

test('a cancelled swipe to reply releases the bubble without opening a reply', async () => {
  await commands.emulateReducedMotion('no-preference');
  onTestFinished(async () => {
    await commands.emulateReducedMotion('reduce');
  });
  setPreference('reducedMotion', false);
  setPreference('zobelMotion', true);
  const onReply = vi.fn();
  const { container } = await mountItem(message('pull', profile.user_id, 'Alice'), 'bubble', {
    onReply,
  });
  const row = container.querySelector('article.message');
  const bubble = container.querySelector<HTMLElement>('.message-main');
  if (!row || !bubble) throw new Error('Missing bubble');
  const touch = (type: string, x: number) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: [{ clientX: x, clientY: 0 }] });
    row.dispatchEvent(event);
  };
  touch('touchstart', 200);
  touch('touchmove', 140);
  await expect.poll(() => Number.parseFloat(bubble.style.scale)).toBeGreaterThan(1);
  touch('touchcancel', 140);
  await expect.poll(() => bubble.style.scale).toBe('');
  expect(onReply).not.toHaveBeenCalled();
});

test.each([true, false])(
  'image glow follows the first available pixels and stays stable on scroll (BlurHash: %s)',
  async (preview) => {
    await commands.emulateReducedMotion('no-preference');
    onTestFinished(async () => {
      setPreference('liveChatQuality', 'auto');
      setPreference('blurMedia', false);
      await commands.emulateReducedMotion('reduce');
    });
    setPreference('reducedMotion', false);
    setPreference('zobelMotion', true);
    setPreference('liveChatQuality', 'high');
    let provideImage!: (data: Uint8Array<ArrayBuffer>) => void;
    const pending = new Promise<Uint8Array<ArrayBuffer>>((resolve) => {
      provideImage = resolve;
    });
    Object.assign(core, { fetchMedia: vi.fn(() => pending) });
    const photo: TimelineItemView = {
      ...message(preview ? 'lit-preview' : 'lit-image', profile.user_id, 'Alice'),
      content: {
        kind: 'image',
        filename: 'blue.png',
        alt: null,
        edited: false,
        source: JSON.stringify({
          Plain: preview ? 'mxc://example.test/lit-preview' : 'mxc://example.test/lit-image',
        }),
        caption: null,
        html: null,
        external_url: null,
        mime: 'image/png',
        width: 600,
        height: 40,
        size: null,
        blurhash: preview ? 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' : null,
        thumbnail: null,
        spoiler: null,
        animated: false,
      },
    };
    const { container } = await mountItem(photo, 'bubble');
    const media = container.querySelector<HTMLElement>('.media-image.image');
    if (!media) throw new Error('Missing media frame');
    const glow = () => media.style.getPropertyValue('--zobel-glow');
    const first = glow();
    if (preview) expect(first).toContain('rgb(');
    else expect(first).toBe('');
    expect(media.querySelector('img')).toBeNull();
    provideImage(await widePng());
    await expect.poll(() => media.classList.contains('painted')).toBe(true);
    const tint = glow();
    if (preview) expect(tint).toBe(first);
    else expect(tint).toContain('rgb(51 102 204');
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    media.style.marginTop = '150vh';
    await frame();
    await frame();
    await frame();
    expect(glow()).toBe(tint);
    media.style.marginTop = '';
    expect(glow()).toBe(tint);
    setPreference('blurMedia', true);
    await expect.poll(glow).toBe('');
    setPreference('blurMedia', false);
    await expect.poll(glow).toBe(tint);
    setPreference('liveChatQuality', 'eco');
    await expect.poll(glow).toBe('');
  }
);

test('the context menu opens the reaction board as a popover at the pointer, not a sheet', async () => {
  await page.viewport(900, 900);
  document.body.style.paddingTop = '560px';
  const screen = await mountItem(message('menu-5', '@alice:example.test', 'Alice'), 'modern', {
    onToggleReaction: vi.fn(),
  });
  const row = document.querySelector<HTMLElement>('article.message');
  if (!row) throw new Error('the message row is not rendered');
  const box = row.getBoundingClientRect();
  const point = { x: box.width / 2, y: box.height - 4 };

  await userEvent.click(screen.getByRole('article').first(), { button: 'right', position: point });
  await userEvent.click(
    screen.getByRole('menu').getByRole('button', { name: 'Add reaction', exact: true })
  );

  await expect.poll(() => document.querySelector('.reaction-picker')).not.toBeNull();
  expect(document.querySelector('.dialog-content-sheet')).toBeNull();
  const board = document.querySelector('.reaction-picker')?.getBoundingClientRect();
  if (!board) throw new Error('the reaction popover is not rendered');
  expect(Math.abs(board.right - (box.left + point.x))).toBeLessThan(48);
  expect(Math.abs(board.bottom - (box.top + point.y))).toBeLessThan(48);
});

function swipeRow(row: HTMLElement, fromX: number, toX: number): void {
  const touch = (type: string, x: number) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', {
      value: type === 'touchend' ? [] : [{ clientX: x, clientY: 20 }],
    });
    row.dispatchEvent(event);
  };
  touch('touchstart', fromX);
  for (let step = 1; step <= 10; step += 1) touch('touchmove', fromX + ((toX - fromX) * step) / 10);
  touch('touchend', toX);
}

function doubleTapRow(row: HTMLElement): void {
  for (let tap = 0; tap < 2; tap += 1) {
    for (const type of ['pointerdown', 'pointerup']) {
      row.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerType: 'touch',
          isPrimary: true,
          clientX: 100,
          clientY: 100,
        })
      );
    }
  }
}

async function mountGestureRow() {
  await page.viewport(412, 915);
  const handlers = { onReply: vi.fn(), onToggleReaction: vi.fn(), onOpenThread: vi.fn() };
  await mountItem(message('gesture', '@alice:example.test', 'Alice'), 'modern', handlers);
  const row = document.querySelector<HTMLElement>('article.message');
  if (!row) throw new Error('the message row is not rendered');
  return { row, ...handlers };
}

const GESTURE_PREFERENCES = [
  'messageSwipeAction',
  'messageSwipeEndAction',
  'messageLongSwipeEndAction',
  'doubleTapAction',
  'doubleTapReaction',
] as const;

function restoreGesturePreferences(): void {
  const before = Object.fromEntries(GESTURE_PREFERENCES.map((key) => [key, preferences[key]]));
  onTestFinished(() => {
    for (const key of GESTURE_PREFERENCES) setPreference(key, before[key] as never);
  });
}

test('by default a left swipe replies, a double tap reacts and a right swipe does nothing', async () => {
  restoreGesturePreferences();
  const { row, onReply, onToggleReaction, onOpenThread } = await mountGestureRow();

  swipeRow(row, 340, 220);
  expect(onReply).toHaveBeenCalledTimes(1);

  doubleTapRow(row);
  expect(onToggleReaction).toHaveBeenCalledTimes(1);
  expect(onToggleReaction.mock.calls[0]).toContain('❤️');

  swipeRow(row, 200, 340);
  expect(onReply).toHaveBeenCalledTimes(1);
  expect(onToggleReaction).toHaveBeenCalledTimes(1);
  expect(onOpenThread).not.toHaveBeenCalled();
});

test('each gesture runs the action set for it', async () => {
  restoreGesturePreferences();
  setPreference('messageSwipeAction', 'react');
  setPreference('messageSwipeEndAction', 'reply');
  setPreference('messageLongSwipeEndAction', 'thread');
  setPreference('doubleTapAction', 'none');
  setPreference('doubleTapReaction', '🔥');
  const { row, onReply, onToggleReaction, onOpenThread } = await mountGestureRow();

  swipeRow(row, 340, 220);
  expect(onToggleReaction).toHaveBeenCalledTimes(1);
  expect(onToggleReaction.mock.calls[0]).toContain('🔥');

  doubleTapRow(row);
  expect(onToggleReaction).toHaveBeenCalledTimes(1);

  swipeRow(row, 100, 220);
  expect(onReply).toHaveBeenCalledTimes(1);

  swipeRow(row, 60, 400);
  expect(onOpenThread).toHaveBeenCalledTimes(1);
});

test('dismissing reaction details on a phone leaves no message menu open', async () => {
  await page.viewport(390, 844);
  const onToggleReaction = vi.fn();
  await mountItem(
    {
      ...message('reaction-menu', '@alice:example.test', 'Alice'),
      reactions: [{ key: '👍', senders: ['@alice:example.test'] }],
    },
    'modern',
    { onToggleReaction }
  );
  const row = document.querySelector<HTMLElement>('article.message');
  const reaction = document.querySelector<HTMLElement>('button.reaction');
  if (!row || !reaction) throw new Error('the message row is not rendered');
  const details = page.getByRole('dialog', { name: 'View reactions', exact: true });
  const actions = page.getByRole('dialog', { name: 'More actions', exact: true });
  const requireBackdrop = () => {
    const backdrop = document.querySelector<HTMLElement>('.dialog-backdrop');
    if (!backdrop) throw new Error('the backdrop is not rendered');
    return backdrop;
  };
  const touch = (target: HTMLElement, type: string, init: PointerEventInit = {}) =>
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerType: 'touch', isPrimary: true, ...init })
    );

  touch(reaction, 'pointerdown');
  await expect.element(details).toBeVisible();
  reaction.dispatchEvent(
    new PointerEvent('contextmenu', { bubbles: true, cancelable: true, pointerType: 'touch' })
  );
  touch(reaction, 'pointerup');
  await expect.element(actions).not.toBeInTheDocument();

  await userEvent.click(page.elementLocator(requireBackdrop()), {
    position: { x: 195, y: 100 },
  });
  await expect.element(details).not.toBeInTheDocument();
  await expect.element(actions).not.toBeInTheDocument();
  expect(document.querySelector('.message-menu')).toBeNull();
  expect(onToggleReaction).not.toHaveBeenCalled();

  touch(reaction, 'pointerdown');
  touch(reaction, 'pointerup');
  await vi.waitFor(() => {
    reaction.click();
    expect(onToggleReaction).toHaveBeenCalledTimes(1);
  });

  touch(row, 'pointerdown');
  await expect.element(actions).toBeVisible();
  touch(row, 'pointerup');
  await expect.element(details).not.toBeInTheDocument();
});

test('the browser names a hovered follow-up message by its sender and text', async () => {
  const screen = await render(TimelineItemHarness, {
    core,
    item: {
      item: message('named', '@bob:example.test', 'Bob'),
      collapsed: true,
      onReply: vi.fn(),
    },
  });
  await userEvent.hover(screen.getByRole('article'));
  await expect.element(screen.getByRole('button', { name: 'Reply' })).toBeInTheDocument();

  const session: CDPSession = cdp();
  const { frameTree } = await session.send('Page.getFrameTree');
  const trees = await Promise.all(
    [frameTree, ...(frameTree.childFrames ?? [])].map(({ frame }) =>
      session.send('Accessibility.getFullAXTree', { frameId: frame.id })
    )
  );
  const article = trees
    .flatMap(({ nodes }) => nodes)
    .find((node) => node.role?.value === 'article');
  expect(article?.name?.value).toMatch(/^Bob Message from Bob /);
});
