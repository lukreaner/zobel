<!--
  One bridge bot: who it is, its login, Discord's servers for mautrix-discord, every command
  its `help` lists as a form, and the conversation with it, where its questions are answered.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
  import ChatCircleIcon from 'phosphor-svelte/lib/ChatCircleIcon';

  import { useCoreClient } from '#lib/core/context.js';
  import { i18n } from '#lib/i18n.js';
  import { roomPathParamFromId } from '#lib/rooms/room-list.svelte.js';
  import Avatar from '#lib/ui/primitives/Avatar.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import LinkButton from '#lib/ui/primitives/LinkButton.svelte';
  import Spinner from '#lib/ui/primitives/Spinner.svelte';
  import { removeManualBot } from '#lib/zobel/bots/bots.svelte.js';
  import { BotConversation } from '#lib/zobel/bots/conversation.svelte.js';
  import type { BridgeBot } from '#lib/zobel/bots/discovery.js';
  import type { BridgeKind } from '#lib/zobel/bots/catalog.js';

  import BotAccount from './BotAccount.svelte';
  import BotCommands from './BotCommands.svelte';
  import BotLog from './BotLog.svelte';
  import DiscordServers from './DiscordServers.svelte';

  interface Props {
    bot: BridgeBot;
    onBack: () => void;
  }

  let { bot, onBack }: Props = $props();
  const core = useCoreClient();
  // The page is keyed by the bot, so the conversation is made once for it.
  // svelte-ignore state_referenced_locally
  const conversation = new BotConversation(core, bot);

  onMount(() => {
    void conversation.open();
    return () => void conversation.close();
  });

  /** How its commands work: by what `help` lists, else by the known bridge. */
  let kind = $derived.by((): BridgeKind => {
    if (conversation.help) {
      if (conversation.knows('list-logins')) return 'megabridge';
      if (conversation.knows('guilds')) return 'discord';
    }
    return bot.bridge?.kind ?? 'legacy';
  });
  let ready = $derived(conversation.state === 'ready');
  let chatHref = $derived(
    conversation.roomId
      ? resolve('/(app)/direct/[roomId]', { roomId: roomPathParamFromId(conversation.roomId) })
      : null
  );
</script>

<div class="bot-detail">
  <div class="bot-head">
    <Button variant="ghost" size="small" onclick={onBack}>
      <ArrowLeftIcon aria-hidden="true" />
      {i18n.t('zobel.bots.back')}
    </Button>
  </div>

  <header class="bot-card">
    <Avatar src={bot.avatar} name={bot.name} id={bot.userId} size="large" decorative />
    <div class="bot-card-text">
      <h2 class="bot-card-name">{bot.name}</h2>
      <span class="bot-card-id">{bot.userId}</span>
      {#if bot.chats > 0}
        <span class="bot-card-id">{i18n.t('zobel.bots.chats', { count: bot.chats })}</span>
      {/if}
    </div>
    <div class="bot-card-actions">
      {#if chatHref}
        <LinkButton href={chatHref} variant="secondary" size="small">
          <ChatCircleIcon aria-hidden="true" />
          {i18n.t('zobel.bots.openChat')}
        </LinkButton>
      {/if}
      {#if bot.manual}
        <Button
          variant="ghost"
          size="small"
          onclick={() => {
            removeManualBot(bot.userId);
            onBack();
          }}
        >
          {i18n.t('zobel.bots.forget')}
        </Button>
      {/if}
    </div>
  </header>

  {#if conversation.state === 'opening' || conversation.state === 'idle'}
    <p class="bot-status" role="status">
      <Spinner small />
      {i18n.t('zobel.bots.connecting')}
    </p>
  {:else if conversation.state === 'silent'}
    <p class="bot-status warn" role="status">{i18n.t('zobel.bots.silent')}</p>
  {:else if conversation.state === 'failed'}
    <p class="bot-status warn" role="alert">
      {i18n.t('zobel.bots.failed', { error: conversation.error ?? '' })}
    </p>
  {/if}

  {#if ready}
    {#if conversation.prefix}
      <p class="bot-note">
        {i18n.t('zobel.bots.notManagementRoom', { prefix: conversation.prefix })}
      </p>
    {/if}
    <BotAccount {conversation} {kind} />
    {#if kind === 'discord'}
      <DiscordServers {conversation} />
    {/if}
    <BotCommands {conversation} />
  {/if}

  {#if conversation.roomId}
    <BotLog {conversation} />
  {/if}
</div>

<style>
  .bot-detail {
    display: flex;
    flex-direction: column;
    gap: var(--space-400);
  }

  .bot-head {
    display: flex;
  }

  .bot-card {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-300);
  }

  .bot-card-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 12rem;
  }

  .bot-card-name {
    font-size: var(--font-size-large, 1.25rem);
    margin: 0;
  }

  .bot-card-id {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    overflow-wrap: anywhere;
  }

  .bot-card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }

  .bot-status,
  .bot-note {
    align-items: center;
    color: var(--surface-var-on-container);
    display: flex;
    gap: var(--space-200);
    margin: 0;
  }

  .bot-status.warn {
    color: var(--warn-on-container, var(--surface-var-on-container));
  }
</style>
