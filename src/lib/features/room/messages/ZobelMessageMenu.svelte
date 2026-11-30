<!--
  Zobel: what a long press on a message opens. In the layout with bubbles and while Zobel's
  motion is on, that is `ZobelMessageFocus.svelte`; everywhere else Sable's sheet. Takes what the
  sheet takes, and the message that was pressed.
-->
<script lang="ts">
  import { untrack } from 'svelte';

  import { motionOn } from '#lib/zobel/motion/on.js';

  import MessageActionSheet from './MessageActionSheet.svelte';
  import type { MessageActions } from './message-menu-items';
  import MessageFocus from './ZobelMessageFocus.svelte';

  type Props = MessageActions & {
    open?: boolean;
    preview?: string | null;
    source?: HTMLElement | null;
  };

  let { open = $bindable(false), preview = null, source = null, ...actions }: Props = $props();

  // Decided once: a menu that is open does not change its kind.
  const focused = untrack(
    () => motionOn() && source?.isConnected === true && source.classList.contains('layout-bubble')
  );
</script>

{#if focused && source}
  <MessageFocus bind:open {source} {...actions} />
{:else}
  <MessageActionSheet bind:open {preview} {...actions} />
{/if}
