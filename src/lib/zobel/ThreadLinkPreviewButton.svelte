<!--
  The button in a thread's header that switches its link previews off, or on in a chat that has
  them off (room-link-previews.svelte.ts). Pressed while the thread shows none.
-->
<script lang="ts">
  import LinkSimpleBreakIcon from 'phosphor-svelte/lib/LinkSimpleBreakIcon';

  import { i18n } from '#lib/i18n.js';
  import { toasts } from '#lib/ui/toasts.svelte.js';
  import PanelHeaderButton from '#lib/ui/primitives/PanelHeaderButton.svelte';

  import {
    setThreadShowsLinkPreviews,
    threadShowsLinkPreviews,
  } from './room-link-previews.svelte.js';

  let { roomId, rootId }: { roomId: string; rootId: string } = $props();

  let shown = $derived(threadShowsLinkPreviews(roomId, rootId));
</script>

<PanelHeaderButton
  class="zobel-thread-link-previews"
  label={i18n.t(shown ? 'zobel.threadLinkPreviewsOff' : 'zobel.threadLinkPreviewsOn')}
  aria-pressed={!shown}
  onclick={() => {
    setThreadShowsLinkPreviews(roomId, rootId, !shown);
    toasts.info(i18n.t(shown ? 'zobel.threadLinkPreviewsAreOff' : 'zobel.threadLinkPreviewsAreOn'));
  }}
>
  <LinkSimpleBreakIcon weight={shown ? 'regular' : 'fill'} />
</PanelHeaderButton>
