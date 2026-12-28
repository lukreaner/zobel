<script lang="ts">
  import type { Style } from './books.svelte.js';
  let { style }: { style: Style } = $props();
</script>

<div
  aria-hidden="true"
  class={['pattern', style.backdrop, { drift: style.animate }]}
  style:--tint={style.color}
></div>

<style>
  .pattern {
    border-radius: inherit;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    position: absolute;
  }

  .pattern::before {
    content: '';
    inset: -12%;
    position: absolute;
  }

  .aurora::before {
    background:
      radial-gradient(ellipse at 86% 20%, var(--tint), transparent 55%),
      radial-gradient(ellipse at 15% 80%, var(--tint), transparent 58%);
    opacity: 0.28;
  }

  .dots::before {
    background: radial-gradient(circle, var(--tint) 1.65px, transparent 1.75px) 0 0 / 28px 28px;
    opacity: 0.24;
  }

  .waves::before {
    background: repeating-radial-gradient(
      ellipse at 10% 110%,
      transparent 0 28px,
      var(--tint) 29px 30px,
      transparent 31px 44px
    );
    opacity: 0.18;
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(html:not([data-reduced-motion='on'])) .drift::before {
      animation: breathe 25s ease-in-out infinite alternate;
    }
  }

  @keyframes breathe {
    to {
      transform: translate(5%, 3%) scale(1.05);
    }
  }
</style>
