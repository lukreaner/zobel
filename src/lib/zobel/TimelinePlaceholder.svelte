<script lang="ts">
  import { i18n } from '#lib/i18n.js';
  import type { TimelineLayout } from '#lib/settings/definitions.js';

  /** Takes what Sable's `TimelineSkeleton` takes, so it can stand in for it unchanged. */
  interface Props {
    layout?: TimelineLayout;
    targetHeight?: number;
  }

  let { layout = 'modern' }: Props = $props();

  /** Widths of the stand-in lines, in percent, oldest first. */
  const LINES = [46, 62, 34, 58, 72, 40, 54, 66, 38];
</script>

<!--
  What a chat shows until its messages are there. Sable builds a screenful of real message
  components with filler text for this, which costs as much as the messages themselves and delays
  them. A chat whose messages are on the device needs no stand-in at all, so these few plain lines
  stay invisible for the first moment and only show when loading really takes a while.
-->
<div
  class={['timeline-placeholder initial zobel-placeholder', `layout-${layout}`]}
  aria-label={i18n.t('timeline.loading')}
  role="status"
>
  {#each LINES as width, index (index)}
    <span class={['line', { own: index % 3 === 2 }]} style:width={`${String(width)}%`}></span>
  {/each}
</div>

<style>
  .zobel-placeholder {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--space-300);
    inset: 0;
    justify-content: flex-end;
    overflow: hidden;
    padding: var(--space-400) var(--page-gutter);
    pointer-events: none;
    position: absolute;
    z-index: 1;
  }

  .line {
    background: var(--surface-var-container);
    border-radius: var(--radius);
    flex: none;
    height: 2.25rem;
    opacity: 0.6;
  }

  .line.own {
    align-self: flex-end;
  }

  /* Messages that are on the device arrive sooner than this, and then no stand-in shows at all. */
  @media (prefers-reduced-motion: no-preference) {
    .zobel-placeholder {
      animation: zobel-placeholder-in 200ms 350ms both;
    }
  }

  @keyframes zobel-placeholder-in {
    from {
      opacity: 0;
    }
  }
</style>
