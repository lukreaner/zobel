<!--
  mautrix-discord: the Discord servers the reader is in, from `guilds status`, and for each how
  much of it reaches Matrix. Choosing a mode sends `guilds bridge`, `guilds bridging-mode` or
  `guilds unbridge` (`guildModeCommands`); unbridging deletes the server's rooms, so it asks.
-->
<script lang="ts">
  import ArrowClockwiseIcon from 'phosphor-svelte/lib/ArrowClockwiseIcon';

  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import ConfirmDialog from '#lib/ui/primitives/ConfirmDialog.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import Spinner from '#lib/ui/primitives/Spinner.svelte';
  import { itemText, type BotConversation } from '#lib/zobel/bots/conversation.svelte.js';
  import {
    GUILD_MODES,
    guildModeCommands,
    parseGuilds,
    type DiscordServer,
    type GuildMode,
  } from '#lib/zobel/bots/replies.js';

  interface Props {
    conversation: BotConversation;
  }

  let { conversation }: Props = $props();

  /** Bridging a whole server creates a room for each channel, which takes a while. */
  const BRIDGE_TIMEOUT_MS = 180_000;

  let servers = $state.raw<DiscordServer[] | null>(null);
  let loading = $state(false);
  let message = $state<string | null>(null);
  let working = $state<string | null>(null);
  let unbridging = $state<DiscordServer | null>(null);
  /** Draws the choices again, so one that was not carried out shows the server's mode again. */
  let revision = $state(0);

  async function load(): Promise<void> {
    loading = true;
    message = null;
    try {
      const reply = await conversation.run('guilds status');
      const text = reply ? itemText(reply) : '';
      servers = reply ? parseGuilds(text) : null;
      if (servers === null) message = text || i18n.t('zobel.bots.noAnswer');
    } finally {
      loading = false;
    }
  }

  let loaded = false;
  $effect(() => {
    if (conversation.state !== 'ready' || loaded) return;
    loaded = true;
    void load();
  });

  async function apply(server: DiscordServer, mode: GuildMode): Promise<void> {
    working = server.id;
    try {
      for (const command of guildModeCommands(server.id, server.mode, mode)) {
        await conversation.run(command, BRIDGE_TIMEOUT_MS);
      }
      await load();
    } finally {
      working = null;
    }
  }

  function choose(server: DiscordServer, value: string): void {
    const mode = GUILD_MODES.find((entry) => entry === value);
    if (!mode || mode === server.mode) return;
    if (mode === 'nothing') unbridging = server;
    else void apply(server, mode);
  }

  const items = GUILD_MODES.map((mode) => ({
    value: mode,
    label: i18n.t(`zobel.bots.guildModes.${mode}`),
  }));
</script>

<SettingsSection
  title={i18n.t('zobel.bots.servers')}
  description={i18n.t('zobel.bots.serversHint')}
  headingId="zobel-bot-servers"
>
  {#snippet titleActions()}
    <Button variant="ghost" size="small" disabled={loading} onclick={() => void load()}>
      <ArrowClockwiseIcon aria-hidden="true" />
      {i18n.t('zobel.bots.refresh')}
    </Button>
  {/snippet}

  {#if loading && servers === null}
    <p class="servers-note"><Spinner small /> {i18n.t('zobel.bots.loadingServers')}</p>
  {:else if servers && servers.length === 0}
    <p class="servers-note">{i18n.t('zobel.bots.noServers')}</p>
  {:else if servers}
    {#key revision}
      <ul class="servers">
        {#each servers as server (server.id)}
          <li class="server">
            <span class="server-text">
              <span class="server-name">{server.name}</span>
              <span class="server-id">{server.id}</span>
            </span>
            {#if working === server.id}
              <Spinner small label={i18n.t('zobel.bots.working')} />
            {/if}
            <Select
              value={server.mode ?? ''}
              aria-label={i18n.t('zobel.bots.serverMode', { name: server.name })}
              disabled={working !== null}
              {items}
              onValueChange={(value) => choose(server, value)}
            />
          </li>
        {/each}
      </ul>
    {/key}
  {:else if message}
    <p class="servers-note">{message}</p>
  {/if}
</SettingsSection>

<ConfirmDialog
  open={unbridging !== null}
  title={i18n.t('zobel.bots.unbridgeTitle', { name: unbridging?.name ?? '' })}
  description={i18n.t('zobel.bots.unbridgeHint')}
  confirmLabel={i18n.t('zobel.bots.unbridge')}
  confirmVariant="danger"
  onConfirm={() => {
    const server = unbridging;
    unbridging = null;
    if (server) void apply(server, 'nothing');
  }}
  onCancel={() => {
    unbridging = null;
    revision += 1;
  }}
/>

<style>
  .servers {
    display: flex;
    flex-direction: column;
    gap: var(--space-200);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .server {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200) var(--space-300);
  }

  .server-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 10rem;
  }

  .server-name {
    font-weight: 600;
  }

  .server-id,
  .servers-note {
    align-items: center;
    color: var(--surface-var-on-container);
    display: flex;
    font-size: var(--font-size-small);
    gap: var(--space-200);
    margin: 0;
  }

  .server :global(.select) {
    min-width: 14rem;
  }
</style>
