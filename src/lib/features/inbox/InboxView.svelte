<script lang="ts">
  import { agenda } from '#lib/zobel/organizer/books.svelte.js';
  import Library from '#lib/zobel/organizer/Library.svelte';
  import Tasks from '#lib/zobel/organizer/Tasks.svelte';
  import Wrapped from '#lib/zobel/organizer/Wrapped.svelte';
  import { say } from '#lib/zobel/organizer/copy.js';
  import FolderIcon from 'phosphor-svelte/lib/FolderSimpleIcon';
  import ChecksIcon from 'phosphor-svelte/lib/ChecksIcon';
  import ChartIcon from 'phosphor-svelte/lib/ChartBarIcon';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { untrack } from 'svelte';
  import { Tabs } from 'bits-ui';
  import ClockCounterClockwiseIcon from 'phosphor-svelte/lib/ClockCounterClockwiseIcon';
  import BookmarkSimpleIcon from 'phosphor-svelte/lib/BookmarkSimpleIcon';
  import LinkButton from '#lib/ui/primitives/LinkButton.svelte';
  import { i18n } from '#lib/i18n.js';
  import AppPageShell from '#lib/ui/primitives/AppPageShell.svelte';
  import { dismissedInvites } from '#lib/rooms/dismissed-invites.svelte.js';
  import { isDeclining } from '#lib/rooms/invites.svelte.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import UnreadBadge from '#lib/ui/primitives/UnreadBadge.svelte';
  import {
    countInvites,
    countNotifications,
    type InboxTab,
    type NotificationFilter,
    parseFilter,
    parseInboxTab,
    pendingInvites,
  } from '#lib/inbox/inbox.js';
  import InviteList from './InviteList.svelte';
  import JoinRequestList from './JoinRequestList.svelte';
  import NotificationList from './NotificationList.svelte';

  const roomList = useRoomList();
  const views = [
    { key: 'inbox', icon: ChecksIcon },
    { key: 'collections', icon: FolderIcon },
    { key: 'wrapped', icon: ChartIcon },
  ] as const;
  const active = $derived(views.find((v) => v.key === page.url.searchParams.get('view')));
  let notificationCounts = $derived({
    unread: 0,
    highlight: countNotifications(roomList.rooms, roomList.badgeUnreadFor),
    marked: false,
  });
  let inviteCounts = $derived({
    unread: 0,
    highlight: countInvites(
      roomList.rooms.filter(
        (room) => !isDeclining(room.room_id) && !dismissedInvites.has(room.room_id)
      )
    ),
    marked: false,
  });

  const landing: InboxTab = untrack(() =>
    inviteCounts.highlight > 0 ? 'invites' : 'notifications'
  );
  let tab = $derived<InboxTab>(parseInboxTab(page.url.searchParams.get('tab'), landing));
  let filter = $derived(parseFilter(page.url.searchParams.get('filter')));

  function selectTab(value: string): void {
    const url = new URL(page.url.href);
    if (value === landing) url.searchParams.delete('tab');
    else url.searchParams.set('tab', value);
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- rewrites the query of the current, already resolved URL
    void goto(`${url.pathname}${url.search}`, { replace: true, reset: false });
  }

  function selectFilter(value: NotificationFilter): void {
    const url = new URL(page.url.href);
    if (value === 'all') url.searchParams.delete('filter');
    else url.searchParams.set('filter', value);

    // eslint-disable-next-line svelte/no-navigation-without-resolve -- rewrites the query of the current, already resolved URL
    void goto(`${url.pathname}${url.search}`, {
      replace: true,
      reset: false,
    });
  }
</script>

<AppPageShell title={i18n.t('nav.inbox')} density="compact">
  {#snippet actions()}
    <LinkButton href={resolve('bookmarks')} variant="ghost" size="small" draggable="false">
      <BookmarkSimpleIcon aria-hidden="true" />
      {i18n.t('inbox.bookmarks')}
    </LinkButton>
  {/snippet}
  <nav class="toolbox" aria-label={i18n.t('nav.inbox')}>
    {#each views as view (view.key)}
      <!-- eslint-disable svelte/no-navigation-without-resolve -- resolved path with query -->
      <a
        href={resolve('/(app)/inbox') + (active === view ? '' : '?view=' + view.key)}
        aria-current={active === view ? 'page' : undefined}
      >
        <view.icon size={20} />{say(view.key)}
      </a>
      <!-- eslint-enable svelte/no-navigation-without-resolve -->
    {/each}
  </nav>
  {#if active}
    <div class="title">
      <h2>{say(active.key)}</h2>
      <a href={resolve('/(app)/inbox')}>{i18n.t('common.close')}</a>
    </div>
    {#key agenda.owner}
      {#if active.key === 'collections'}
        <Library />
      {:else if active.key === 'wrapped'}
        <Wrapped />
      {:else}
        <Tasks />
      {/if}
    {/key}
  {:else}
    <a class="memories" href={resolve('/(app)/memories')}>
      <ClockCounterClockwiseIcon size={20} />{i18n.t('zobel.trip.title')}
    </a>
    <Tabs.Root bind:value={tab} onValueChange={selectTab} class="inbox">
      <Tabs.List class="inbox-tabs" aria-label={i18n.t('nav.inbox')}>
        <Tabs.Trigger value="notifications" class="inbox-tab">
          {i18n.t('inbox.notifications')}
          <UnreadBadge counts={notificationCounts} aria-hidden="true" />
        </Tabs.Trigger>
        <Tabs.Trigger value="invites" class="inbox-tab">
          {i18n.t('inbox.invitesTab')}
          <UnreadBadge counts={inviteCounts} aria-hidden="true" />
        </Tabs.Trigger>
        <Tabs.Trigger value="requests" class="inbox-tab">
          {i18n.t('room.membersRequests')}
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="notifications">
        <NotificationList {filter} onFilter={selectFilter} />
      </Tabs.Content>
      <Tabs.Content value="invites">
        <InviteList />
        {#if pendingInvites(roomList.rooms).length === 0}
          <p class="empty">{i18n.t('inbox.invitesEmpty')}</p>
        {/if}
      </Tabs.Content>
      <Tabs.Content value="requests">
        <JoinRequestList />
      </Tabs.Content>
    </Tabs.Root>
  {/if}
</AppPageShell>

<style>
  .toolbox,
  .title {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
    margin-bottom: var(--space-400);
  }

  .title a {
    color: var(--primary-main);
  }

  .toolbox a {
    align-items: center;
    background: var(--surface-var-container);
    border-radius: 0.9rem;
    color: var(--surface-on-container);
    display: flex;
    flex: 1 1 7rem;
    font-weight: 600;
    gap: var(--space-200);
    justify-content: center;
    min-height: 2.9rem;
    padding: var(--space-200);
    text-align: center;
    text-decoration: none;
  }

  .toolbox a:hover,
  .toolbox a[aria-current] {
    background: var(--primary-main);
    color: var(--primary-on-main);
  }

  @media (width < 30rem) {
    .toolbox {
      display: grid;
      gap: var(--space-100);
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .toolbox a {
      align-self: stretch;
      flex-direction: column;
      font-size: var(--font-size-small);
      gap: var(--space-100);
      overflow-wrap: anywhere;
      padding: var(--space-200) var(--space-050);
    }
  }

  .title h2 {
    flex: 1;
    font-size: var(--font-size-heading);
    margin: 0;
  }

  .memories {
    align-items: center;
    background: linear-gradient(
      110deg,
      color-mix(in srgb, var(--primary-main), midnightblue 65%),
      rebeccapurple
    );
    border-radius: 1rem;
    color: white;
    display: flex;
    font-weight: 550;
    gap: var(--space-250);
    margin-bottom: var(--space-300);
    min-height: 2.8rem;
    padding: var(--space-250) var(--space-400);
    text-decoration: none;
  }

  .memories::after {
    color: wheat;
    content: '✧  ✦';
    margin-inline-start: auto;
  }

  .memories:hover {
    text-decoration: underline;
  }

  :global(.inbox) {
    display: grid;
    gap: var(--space-300);
  }

  :global(.inbox-tabs) {
    border-bottom: var(--border-width) solid var(--surface-container-line);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-300);
  }

  :global(.inbox-tab) {
    align-items: center;
    background: transparent;
    border: 0;
    border-bottom: var(--border-width-500) solid transparent;
    color: var(--surface-var-on-container);
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    gap: var(--space-200);
    min-height: var(--control-height-400);
    padding: var(--space-200) var(--space-100);
  }

  :global(.inbox-tab[data-state='active']) {
    border-bottom-color: var(--primary-main);
    color: var(--primary-main);
    font-weight: var(--font-weight-medium);
  }

  :global(.inbox-tab:hover) {
    background: var(--surface-container-hover);
  }

  .empty {
    color: var(--surface-var-on-container);
    margin: 0;
    text-align: center;
  }

  @media (pointer: coarse) {
    :global(.inbox-tab) {
      min-height: 2.75rem;
    }
  }
</style>
