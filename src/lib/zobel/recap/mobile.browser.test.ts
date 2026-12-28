import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { expect, test, vi } from 'vitest';
import type { TimelineItemView } from '#src/generated/protocol';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { createCoreStub } from '#lib/core/__mocks__/context.js';
import { roomView } from '#lib/test-support/room-views.js';
import { RoomSession } from '#lib/features/room/room-session.svelte.js';
import type { RoomPanels } from '#lib/features/room/room-panels.svelte.js';
import RoomDetailsPanel from '#lib/features/room/RoomDetailsPanel.svelte';
import RoomHeaderMenu from '#lib/features/room/RoomHeaderMenu.svelte';
import RoomRecap from './RoomRecap.svelte';

const context = vi.hoisted(() => ({}) as { core: CoreClient });
vi.mock('#lib/core/context.js', async (original) => ({
  ...(await original<typeof import('#lib/core/context.js')>()),
  useCoreClient: () => context.core,
}));
vi.mock('#lib/rooms/presence.svelte.js', async (original) => ({
  ...(await original<typeof import('#lib/rooms/presence.svelte.js')>()),
  usePresenceStore: () => ({ get: () => null, peek: () => null }),
}));
vi.mock('#lib/rooms/room-list.svelte.js', async (original) => ({
  ...(await original<typeof import('#lib/rooms/room-list.svelte.js')>()),
  useRoomList: () => ({ rooms: [], byId: () => undefined }),
}));

test.each(['phone', 'desktop'])(
  'open the recap via the %s chat menu after a read receipt',
  async (mode) => {
    const phone = mode === 'phone';
    await page.viewport(phone ? 375 : 1200, 812);
    const room = { ...roomView({ name: 'General' }), unread: 1 };
    context.core = createCoreStub({
      session: { user_id: '@me:local', account_id: 'a' },
      rpc: {
        search: { messages: vi.fn(() => Promise.resolve({ hits: [] })) },
        notifications: {
          settings: vi.fn(() => Promise.resolve({ room: null, default: 'mentions' })),
        },
      },
    }) as unknown as CoreClient;
    const message = (id: string, timestamp: number, body: string) =>
      ({
        event_id: id,
        sender: '@ben:local',
        sender_name: 'Ben',
        timestamp,
        visibility: 'always',
        mention: 'none',
        content: { kind: 'message', body, html: body },
      }) as TimelineItemView;
    const before = message('$read', 100, 'Old schedule');
    const after = message('$new', 200, 'The show moved to Friday.');
    const divider = { event_id: null, content: { kind: 'read_marker' } } as TimelineItemView;
    const onJump = vi.fn();
    const recap = await render(RoomRecap, {
      room,
      items: [before, divider, after],
      marker: null,
      onJump,
    });
    await recap.rerender({ room: { ...room, unread: 0 }, items: [before, after] });

    // Plain tsc sees SvelteComponent here without the component's exported methods.
    const dialog = recap.component as unknown as { show(): void };
    let closeDetails = () => {};
    const actions = {
      room,
      onMarkRead: vi.fn(),
      onMarkUnread: vi.fn(),
      onInvite: vi.fn(),
      onSettings: vi.fn(),
      onReport: vi.fn(),
      onLeave: vi.fn(),
      onRecap: () => {
        closeDetails();
        dialog.show();
      },
    };
    if (phone) {
      const details = await render(RoomDetailsPanel, {
        ...actions,
        open: true,
        panels: {} as RoomPanels,
        roomSession: new RoomSession(
          context.core.rpc,
          { set: vi.fn() },
          { get: vi.fn(), set: vi.fn() }
        ),
        memberLoader: { roomId: room.room_id, members: [], loading: false },
        rules: null,
        rulesSourceName: null,
        onMatrixLink: vi.fn(),
        onMemberProfile: vi.fn(),
        onJump,
        onSearch: vi.fn(),
        onJumpToTime: vi.fn(),
        onOpenThread: vi.fn(),
      });
      closeDetails = () => void details.rerender({ open: false });
    } else {
      await render(RoomHeaderMenu, {
        ...actions,
        canInvite: false,
        compact: false,
        onMembers: vi.fn(),
      });
    }
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('menuitem', { name: 'What did I miss?' }).click();
    await expect.element(page.getByRole('dialog', { name: 'What did I miss?' })).toBeVisible();
    await expect.element(page.getByText('Old schedule')).not.toBeInTheDocument();
    await page.getByText('The show moved to Friday.').click();
    expect(onJump).toHaveBeenCalledWith('$new');
  }
);
