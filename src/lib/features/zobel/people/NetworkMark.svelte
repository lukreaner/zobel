<!-- Above a message in a joined chat: the network it went over. -->
<script lang="ts">
  import type { RoomListItemView } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import { preferences } from '#lib/settings/preferences.svelte.js';
  import { networkName } from '#lib/zobel/people/network.js';

  let { room, own }: { room: RoomListItemView; own: boolean } = $props();

  let right = $derived(own && preferences.alignOwnMessages && preferences.layout === 'bubble');
</script>

<p class={['zobel-network-mark', { right }]}>
  {i18n.t('zobel.people.via', { network: networkName(room) })}
</p>

<style>
  .zobel-network-mark {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    margin: 0;
    padding-block-start: var(--space-100);
    padding-inline: calc(var(--avatar-size-small) + var(--timeline-row-gap, var(--space-300))) 0;
  }

  .right {
    text-align: end;
  }
</style>
