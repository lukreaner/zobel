<script lang="ts">
  import type { ClassValue } from 'svelte/elements';

  import type { RuntimeConfig } from '#lib/config/runtime-config.js';
  import { logoUrl } from '#lib/deployment/brand.js';
  // Zobel: its own sticker of a sable in place of Sable's logo (docs/zobel.md).
  import logo from '#lib/zobel/app-icons/sticker.svg';
  // Zobel: or a picture of one's own (src/lib/zobel/custom-logo.svelte.ts).
  import { customLogo } from '#lib/zobel/custom-logo.svelte.js';

  interface Props {
    class?: ClassValue;
    config?: RuntimeConfig;
  }

  let { class: className = '', config }: Props = $props();
</script>

<img
  class={[
    'brand-mark',
    { 'zobel-mark': !customLogo.url && !logoUrl(config), 'zobel-own-mark': !!customLogo.url },
    className,
  ]}
  src={customLogo.url ?? logoUrl(config) ?? logo}
  alt=""
/>

<style>
  .brand-mark {
    filter: drop-shadow(0 0.375rem 0.625rem var(--shadow-color));
    height: 4rem;
    width: 4rem;
  }

  /* Zobel's icon is a square for a launcher, with room around the sable. Cut closer and round, it
     takes the place of Sable's round logo. */
  .zobel-mark {
    border-radius: 50%;
    object-view-box: inset(12%);
  }

  .zobel-own-mark {
    border-radius: 50%;
    object-fit: cover;
  }
</style>
