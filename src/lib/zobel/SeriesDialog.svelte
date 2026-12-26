<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import DialogFrame from '#lib/ui/primitives/DialogFrame.svelte';
  import type { Scope } from './calendar.js';

  interface Props {
    action: 'edit' | 'delete';
    modelled: boolean;
    onChoose: (scope: Scope | null) => void;
  }

  let { action, modelled, onChoose }: Props = $props();
  let title = $derived(i18n.t(action === 'edit' ? 'zobel.series.edit' : 'zobel.series.delete'));
</script>

<DialogFrame
  open
  variant="verification"
  label={title}
  onOpenChange={(open) => {
    if (!open) onChoose(null);
  }}
>
  <div class="choices">
    <h2>{title}</h2>
    {#if !modelled}
      <p>{i18n.t('zobel.series.unsupported')}</p>
    {:else}
      {#if action === 'edit'}
        <p>{i18n.t('zobel.series.answers')}</p>
      {/if}
      <Button onclick={() => onChoose('one')}>{i18n.t('zobel.series.one')}</Button>
      <Button onclick={() => onChoose('following')}>{i18n.t('zobel.series.following')}</Button>
    {/if}
    <Button onclick={() => onChoose('all')}>{i18n.t('zobel.series.all')}</Button>
    <Button variant="ghost" onclick={() => onChoose(null)}>{i18n.t('common.cancel')}</Button>
  </div>
</DialogFrame>

<style>
  .choices {
    display: grid;
    gap: var(--space-300);
  }

  h2 {
    font-size: var(--font-size-heading);
    margin: 0;
  }

  p {
    margin: 0;
    color: var(--surface-var-on-container);
  }
</style>
