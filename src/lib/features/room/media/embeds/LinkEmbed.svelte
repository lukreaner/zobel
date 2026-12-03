<script lang="ts">
  import type { UrlPreviewView } from '#src/generated/protocol';

  import { useLinkPreviewsShown } from '#lib/zobel/room-link-previews.svelte.js';

  import LinkPreviewCard from '../LinkPreviewCard.svelte';
  import { findEmbed } from './providers';

  // Zobel: a chat can have its link previews switched off (room-link-previews.svelte.ts).
  const linkPreviewsShown = useLinkPreviewsShown();

  interface Props {
    url: string;
    encrypted: boolean | null;
    bundled?: UrlPreviewView | null;
  }

  let { url, encrypted, bundled = null }: Props = $props();
  let Embed = $derived(findEmbed(url, encrypted));
</script>

{#if !linkPreviewsShown()}
  <!-- Zobel: no link previews in this chat. -->
{:else if Embed}
  <Embed {url} {encrypted} {bundled} />
{:else}
  <LinkPreviewCard {url} {encrypted} {bundled} />
{/if}
