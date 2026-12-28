import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import type { TimelineItemView } from '#src/generated/protocol';
import { createCoreStub } from '#lib/core/__mocks__/context.js';
import RecapDialog from './RecapDialog.svelte';

const context = vi.hoisted(() => ({}) as { core: unknown });
vi.mock('#lib/core/context.js', async (original) => ({
  ...(await original<typeof import('#lib/core/context.js')>()),
  useCoreClient: () => context.core,
}));

test('on a phone the recap combines a local index hit and a loaded message without marking either read', async () => {
  await page.viewport(360, 740);
  const hits = [
    {
      room_id: '!party',
      event_id: '$question',
      sender: '@mila:local',
      origin_server_ts: 10000,
      body: 'Can you pick us up?',
    },
    {
      room_id: '!party',
      event_id: '$read',
      sender: '@mila:local',
      origin_server_ts: 7000,
      body: 'Already read',
    },
  ];
  const core = createCoreStub({
    session: { user_id: '@me:local', account_id: 'a' },
    rpc: { search: { messages: vi.fn(() => Promise.resolve({ hits })) } },
  });
  context.core = core;
  const onJump = vi.fn();
  const onClose = vi.fn();
  const items = [
    {
      event_id: '$plan',
      sender: '@ben:local',
      sender_name: 'Ben',
      timestamp: 12000,
      visibility: 'always',
      mention: 'none',
      content: { kind: 'message', body: 'Friday at 7pm works.', html: 'Friday at 7pm works.' },
    },
  ] as TimelineItemView[];
  await render(RecapDialog, {
    roomId: '!party',
    name: 'Friday dinner',
    items,
    marker: '$read',
    unread: 2,
    onJump,
    onClose,
  });
  await expect.element(page.getByText('Can you pick us up?')).toBeVisible();
  await expect.element(page.getByText('Friday at 7pm works.')).toBeVisible();
  await expect.element(page.getByText('Already read')).not.toBeInTheDocument();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  await page.getByText('Can you pick us up?').click();
  expect(onJump).toHaveBeenCalledWith('$question');
  expect(onClose).toHaveBeenCalledOnce();
  expect(core.rpc.timeline.markRead).not.toHaveBeenCalled();
});

test('the recap selects an on-device voice and stops it when closing the dialog', async () => {
  const local = { lang: 'en-US', localService: true, name: 'On device' };
  const speak = vi.fn<(utterance: SpeechSynthesisUtterance) => void>();
  const cancel = vi.fn();
  const synthesis = Object.assign(new EventTarget(), {
    getVoices: () => [{ lang: 'en-US', localService: false, name: 'Remote' }, local],
    speak,
    cancel,
  });
  vi.stubGlobal('speechSynthesis', synthesis);
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    }
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  context.core = createCoreStub({
    session: { user_id: '@me:local', account_id: 'a' },
    rpc: {
      search: {
        messages: vi.fn(() =>
          Promise.resolve({
            hits: [
              {
                room_id: '!party',
                event_id: '$incoming',
                sender: '@alba:local',
                origin_server_ts: 5000,
                body: 'The meeting was postponed.',
              },
            ],
          })
        ),
      },
    },
  });
  const dialog = await render(RecapDialog, {
    roomId: '!party',
    name: 'Friday dinner',
    items: [],
    marker: null,
    unread: 1,
    onJump: vi.fn(),
    onClose: vi.fn(),
  });
  await page.getByRole('button', { name: 'Read aloud on this device' }).click();
  expect(speak).toHaveBeenCalledOnce();
  const [utterance] = speak.mock.calls[0];
  expect(utterance.voice).toBe(local);
  expect(utterance.text).toContain('The meeting was postponed.');
  await dialog.unmount();
  expect(cancel).toHaveBeenCalledOnce();
});
