<!--
  Whether a new conversation with one person starts encrypted, in "New chat" (Sable's find or
  join dialog), as Sable's own form under /direct already asks. The server's policy is the
  starting point; where it forbids encryption, nothing is asked.

  Only a choice someone made is passed on: Sable's core then opens an existing conversation only
  when its encryption matches, and starts a new one otherwise. Left alone, a person's existing
  conversation opens as before, and a new one follows the policy.
-->
<script lang="ts">
  import { useCoreClient } from '#lib/core/context.js';
  import { loadE2eePolicy } from '#lib/deployment/e2ee-policy.svelte.js';
  import { i18n } from '#lib/i18n.js';
  import Switch from '#lib/ui/primitives/Switch.svelte';

  interface Props {
    /** The choice, for `openDirectMessage`: undefined until the switch is used. */
    encrypted?: boolean;
  }

  let { encrypted = $bindable() }: Props = $props();

  const policy = loadE2eePolicy(useCoreClient());
  let choice = $state<boolean | null>(null);

  $effect(() => {
    encrypted = policy.current.forceDisabled ? undefined : (choice ?? undefined);
  });
</script>

{#if !policy.current.forceDisabled}
  <div class="zobel-direct-encryption">
    <div class="text">
      <span class="label">{i18n.t('zobel.directEncryption')}</span>
      <p class="hint">{i18n.t('zobel.directEncryptionHint')}</p>
    </div>
    <Switch
      checked={choice ?? policy.current.defaultEncrypted}
      label={i18n.t('zobel.directEncryption')}
      onCheckedChange={(next: boolean) => {
        choice = next;
      }}
    />
  </div>
{/if}

<style>
  .zobel-direct-encryption {
    align-items: center;
    display: flex;
    gap: var(--space-400);
    justify-content: space-between;
  }

  .text {
    display: grid;
    gap: var(--space-100);
    min-width: 0;
  }

  .label {
    font-size: var(--font-size-small);
    font-weight: var(--font-weight-medium);
    line-height: var(--line-height-heading);
  }

  .hint {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    line-height: var(--line-height-body);
    margin: 0;
  }
</style>
