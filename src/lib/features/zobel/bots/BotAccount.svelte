<!--
  A bot's login: whether the reader is logged in to the other network, logging in (the bot's
  questions, QR codes and pairing codes appear in the conversation below) and logging out.
  Bridges on `bridgev2` answer `list-logins` and can hold several logins; mautrix-discord and
  the older bridges answer `ping`.
-->
<script lang="ts">
  import SignInIcon from 'phosphor-svelte/lib/SignInIcon';
  import SignOutIcon from 'phosphor-svelte/lib/SignOutIcon';
  import ArrowClockwiseIcon from 'phosphor-svelte/lib/ArrowClockwiseIcon';

  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import ConfirmDialog from '#lib/ui/primitives/ConfirmDialog.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import StatusBadge from '#lib/ui/primitives/StatusBadge.svelte';
  import { knownLogin, rememberLogin } from '#lib/zobel/bots/bots.svelte.js';
  import type { BridgeKind } from '#lib/zobel/bots/catalog.js';
  import { itemText, type BotConversation } from '#lib/zobel/bots/conversation.svelte.js';
  import {
    loginWorks,
    parseLoginFlows,
    parseLogins,
    parsePing,
    type BridgeLogin,
    type LoginFlow,
    type LoginState,
  } from '#lib/zobel/bots/replies.js';

  import { loginBadge } from './login-badge.js';

  interface Props {
    conversation: BotConversation;
    kind: BridgeKind;
  }

  let { conversation, kind }: Props = $props();
  let userId = $derived(conversation.bot.userId);

  let loginState = $state<LoginState | null>(null);
  $effect.pre(() => {
    loginState ??= knownLogin(userId)?.state ?? null;
  });
  let detail = $state<string | null>(null);
  let logins = $state.raw<BridgeLogin[]>([]);
  let flows = $state.raw<LoginFlow[]>([]);
  let checking = $state(false);
  let loggingIn = $state(false);
  let leaving = $state<{ id: string | null; name: string } | null>(null);
  /** The newest message when a login started: replies after it may finish it. */
  let loginFrom = $state<string | null>(null);

  async function check(): Promise<void> {
    checking = true;
    try {
      if (kind === 'megabridge') {
        const reply = await conversation.run('list-logins');
        const text = reply ? itemText(reply) : '';
        const found = reply ? parseLogins(text) : null;
        logins = found ?? [];
        loginState =
          found === null
            ? 'unknown'
            : found.length === 0
              ? 'out'
              : found.some((login) => loginWorks(login.state))
                ? 'in'
                : 'broken';
        detail = found?.map((login) => login.name || login.id).join(', ') || null;
      } else {
        const reply = await conversation.run('ping');
        const text = reply ? itemText(reply) : '';
        loginState = reply ? parsePing(text) : 'unknown';
        detail = /logged in as (\S+)/i.exec(text)?.[1] ?? null;
      }
      rememberLogin(userId, {
        state: loginState,
        detail,
        checkedAt: Date.now(),
        accountId: conversation.accountId,
      });
    } finally {
      checking = false;
    }
  }

  // Once the bot has answered `help`, and each time this page opens.
  let checked = false;
  $effect(() => {
    if (conversation.state !== 'ready' || checked) return;
    checked = true;
    void check();
  });

  async function login(flow?: string): Promise<void> {
    flows = [];
    loggingIn = true;
    loginFrom = conversation.messages.at(-1)?.id ?? null;
    const reply = await conversation.run(flow ? `login ${flow}` : 'login');
    const offered = reply ? parseLoginFlows(itemText(reply)) : [];
    if (!flow && offered.length > 0) flows = offered;
  }

  async function cancel(): Promise<void> {
    loggingIn = false;
    flows = [];
    if (conversation.knows('cancel')) await conversation.run('cancel', 10_000);
  }

  // A login ends with the bot's word that it worked (or failed); then the state is read again.
  $effect(() => {
    if (!loggingIn) return;
    const messages = conversation.messages;
    const start = loginFrom === null ? 0 : messages.findIndex((item) => item.id === loginFrom) + 1;
    const done = messages
      .slice(start)
      .some(
        (item) =>
          item.sender === userId &&
          /successfully logged in|logged in as|login successful|error logging in|failed to/i.test(
            itemText(item)
          )
      );
    if (!done) return;
    loggingIn = false;
    void check();
  });

  async function logout(): Promise<void> {
    const target = leaving;
    leaving = null;
    if (!target) return;
    await conversation.run(target.id ? `logout ${target.id}` : 'logout');
    await check();
  }

  let badge = $derived(loginState ? loginBadge(loginState) : null);
</script>

<SettingsSection
  title={i18n.t('zobel.bots.account')}
  description={i18n.t('zobel.bots.accountHint')}
  headingId="zobel-bot-account"
>
  {#snippet titleActions()}
    <Button variant="ghost" size="small" disabled={checking} onclick={() => void check()}>
      <ArrowClockwiseIcon aria-hidden="true" />
      {i18n.t('zobel.bots.check')}
    </Button>
  {/snippet}

  <div class="account">
    <div class="account-state" aria-live="polite">
      {#if checking}
        <span>{i18n.t('zobel.bots.checking')}</span>
      {:else if badge}
        <StatusBadge label={i18n.t(badge.label)} variant={badge.variant} />
        {#if detail}<span class="account-detail">{detail}</span>{/if}
      {/if}
    </div>

    {#if kind === 'megabridge' && logins.length > 0}
      <ul class="logins">
        {#each logins as entry (entry.id)}
          <li class="login">
            <span class="login-name">{entry.name || entry.id}</span>
            <span class="login-state">{entry.state}</span>
            <Button
              variant="ghost"
              size="small"
              onclick={() => (leaving = { id: entry.id, name: entry.name || entry.id })}
            >
              <SignOutIcon aria-hidden="true" />
              {i18n.t('zobel.bots.logout')}
            </Button>
          </li>
        {/each}
      </ul>
    {/if}

    <div class="account-actions">
      {#if loggingIn}
        <Button variant="secondary" onclick={() => void cancel()}>
          {i18n.t('zobel.bots.cancelLogin')}
        </Button>
      {:else if loginState !== 'in' || kind === 'megabridge'}
        <Button variant="primary" onclick={() => void login()}>
          <SignInIcon aria-hidden="true" />
          {kind === 'megabridge' && logins.length > 0
            ? i18n.t('zobel.bots.loginAnother')
            : i18n.t('zobel.bots.login')}
        </Button>
      {/if}
      {#if kind !== 'megabridge' && loginState !== 'out' && loginState !== null}
        <Button
          variant="ghost"
          onclick={() => (leaving = { id: null, name: detail ?? conversation.bot.name })}
        >
          <SignOutIcon aria-hidden="true" />
          {i18n.t('zobel.bots.logout')}
        </Button>
      {/if}
    </div>

    {#if flows.length > 0}
      <div class="flows">
        <p class="flows-title">{i18n.t('zobel.bots.chooseFlow')}</p>
        {#each flows as flow (flow.id)}
          <Button variant="secondary" onclick={() => void login(flow.id)}>
            {flow.description}
          </Button>
        {/each}
      </div>
    {:else if loggingIn}
      <p class="account-hint">{i18n.t('zobel.bots.loginFollow')}</p>
    {/if}
  </div>
</SettingsSection>

<ConfirmDialog
  open={leaving !== null}
  title={i18n.t('zobel.bots.logoutTitle')}
  description={i18n.t('zobel.bots.logoutHint', { name: leaving?.name ?? '' })}
  confirmLabel={i18n.t('zobel.bots.logout')}
  confirmVariant="danger"
  onConfirm={() => void logout()}
  onCancel={() => (leaving = null)}
/>

<style>
  .account {
    display: flex;
    flex-direction: column;
    gap: var(--space-300);
  }

  .account-state {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
    min-height: var(--control-height-small);
  }

  .account-detail,
  .login-state,
  .account-hint,
  .flows-title {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
  }

  .logins {
    display: flex;
    flex-direction: column;
    gap: var(--space-100);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .login {
    align-items: center;
    display: flex;
    gap: var(--space-200);
  }

  .login-name {
    flex: 1;
    font-weight: 600;
  }

  .account-actions,
  .flows {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
  }

  .flows-title {
    flex-basis: 100%;
  }
</style>
