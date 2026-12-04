<!--
  Bot management (Settings → Bots, and the page /bots for the phone's bottom bar): the bridge
  bots of the account, and a page for each that does by buttons what its commands do. See
  "Bot management" in docs/zobel.md.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import ArrowClockwiseIcon from 'phosphor-svelte/lib/ArrowClockwiseIcon';
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon';
  import PlusIcon from 'phosphor-svelte/lib/PlusIcon';

  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import AppPageShell from '#lib/ui/primitives/AppPageShell.svelte';
  import Avatar from '#lib/ui/primitives/Avatar.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import EmptyState from '#lib/ui/primitives/EmptyState.svelte';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import Spinner from '#lib/ui/primitives/Spinner.svelte';
  import StatusBadge from '#lib/ui/primitives/StatusBadge.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';
  import { addManualBot, isUserId, knownLogin, manualBots } from '#lib/zobel/bots/bots.svelte.js';
  import { findBridgeBots, type BridgeBot } from '#lib/zobel/bots/discovery.js';

  import BotDetail from './BotDetail.svelte';
  import { loginBadge } from './login-badge.js';

  const core = useCoreClient();
  const roomList = useRoomList();

  let bots = $state.raw<BridgeBot[]>([]);
  let loading = $state(true);
  let selected = $state<string | null>(null);
  let adding = $state('');
  let selectedBot = $derived(bots.find((bot) => bot.userId === selected) ?? null);
  /** What finding bots reads: the bridged chats and the direct chats with one person. */
  let sources = $derived(
    roomList.rooms
      .filter((room) => room.bridge || (room.is_direct && room.direct_targets.length === 1))
      .map((room) => `${room.room_id}:${room.bridge?.network ?? ''}`)
      .join(',')
  );

  async function refresh(): Promise<void> {
    loading = true;
    try {
      bots = await findBridgeBots(core, roomList.rooms, manualBots());
    } catch (error) {
      console.warn('[zobel bots] the bots were not found', error);
    } finally {
      loading = false;
    }
  }

  // Once the room list is there, again when a chat is bridged or a bot is added by hand.
  $effect(() => {
    if (sources === '' && manualBots().length === 0) {
      if (roomList.rooms.length > 0) loading = false;
      return;
    }
    untrack(() => void refresh());
  });

  function add(event: SubmitEvent): void {
    event.preventDefault();
    if (!isUserId(adding)) return;
    addManualBot(adding);
    selected = adding.trim();
    adding = '';
  }
</script>

<AppPageShell maxWidth="56rem" title={i18n.t('zobel.bots.title')} density="compact">
  {#snippet actions()}
    {#if !selectedBot}
      <IconButton
        variant="ghost"
        size="small"
        label={i18n.t('zobel.bots.refresh')}
        disabled={loading}
        onclick={() => void refresh()}
      >
        <ArrowClockwiseIcon />
      </IconButton>
    {/if}
  {/snippet}

  {#if selectedBot}
    {#key selectedBot.userId}
      <BotDetail bot={selectedBot} onBack={() => (selected = null)} />
    {/key}
  {:else}
    <SettingsSection
      title={i18n.t('zobel.bots.bridges')}
      description={i18n.t('zobel.bots.bridgesHint')}
      headingId="zobel-bots-list"
    >
      {#if loading && bots.length === 0}
        <div class="bots-loading"><Spinner small label={i18n.t('zobel.bots.searching')} /></div>
      {:else if bots.length === 0}
        <EmptyState title={i18n.t('zobel.bots.none')} description={i18n.t('zobel.bots.noneHint')} />
      {:else}
        <ul class="bot-list">
          {#each bots as bot (bot.userId)}
            {@const login = knownLogin(bot.userId)}
            <li>
              <button type="button" class="bot-row" onclick={() => (selected = bot.userId)}>
                <Avatar src={bot.avatar} name={bot.name} id={bot.userId} size="medium" decorative />
                <span class="bot-text">
                  <span class="bot-name">{bot.name}</span>
                  <span class="bot-id">{bot.userId}</span>
                  {#if bot.chats > 0}
                    <span class="bot-chats">
                      {i18n.t('zobel.bots.chats', { count: bot.chats })}
                    </span>
                  {/if}
                </span>
                {#if login}
                  {@const badge = loginBadge(login.state)}
                  <StatusBadge label={i18n.t(badge.label)} variant={badge.variant} />
                {/if}
                <CaretRightIcon class="bot-caret" aria-hidden="true" />
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </SettingsSection>

    <SettingsSection
      title={i18n.t('zobel.bots.add')}
      description={i18n.t('zobel.bots.addHint')}
      headingId="zobel-bots-add"
    >
      <form class="bot-add" onsubmit={add}>
        <TextInput
          bind:value={adding}
          placeholder="@discordbot:example.org"
          aria-label={i18n.t('zobel.bots.addLabel')}
          autocomplete="off"
          spellcheck={false}
        />
        <Button type="submit" variant="secondary" disabled={!isUserId(adding)}>
          <PlusIcon aria-hidden="true" />
          {i18n.t('zobel.bots.addButton')}
        </Button>
      </form>
    </SettingsSection>
  {/if}
</AppPageShell>

<style>
  .bots-loading {
    display: flex;
    justify-content: center;
    padding: var(--space-400);
  }

  .bot-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-100);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .bot-row {
    align-items: center;
    background: var(--surface-container);
    border: 0;
    border-radius: var(--radius);
    color: inherit;
    cursor: pointer;
    display: flex;
    font: inherit;
    gap: var(--space-300);
    padding: var(--space-200) var(--space-300);
    text-align: start;
    width: 100%;
  }

  .bot-row:hover {
    background: var(--surface-container-active, var(--bg-container-active));
  }

  .bot-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .bot-name {
    font-weight: 600;
  }

  .bot-id,
  .bot-chats {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bot-row :global(.bot-caret) {
    color: var(--surface-var-on-container);
    flex: none;
  }

  .bot-add {
    display: flex;
    gap: var(--space-200);
  }
</style>
