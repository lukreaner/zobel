<script lang="ts">
  import { currentDirection, inlineSide } from '#lib/language.svelte.js';
  import { DropdownMenu } from 'bits-ui';
  import type { Snippet } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';

  import { i18n } from '#lib/i18n.js';
  import { AppLayout } from '#lib/ui/app-layout.svelte.js';
  import type { CursorAnchor } from '#lib/ui/cursor-anchor.js';
  import { overlayLayer } from '#lib/ui/overlay-layer.js';
  import { collisionPadding } from '#lib/ui/titlebar-inset.svelte.js';

  import BottomSheet from './BottomSheet.svelte';
  import { setActionMenuSurface } from './action-menu.js';
  import './menu.css';
  import { scrollHint } from '#lib/ui/scroll-hint.js';
  import { holdOverlayBack } from '#lib/platform/overlay-back.svelte.js';
  import { floatPadding, menusFloat } from '#lib/zobel/motion/float-menu.js';

  interface Props {
    open?: boolean;
    label: string;
    class?: string;
    anchor?: HTMLElement | CursorAnchor | null;
    side?: 'top' | 'bottom' | 'left' | 'right';
    align?: 'start' | 'center' | 'end';
    sideOffset?: number;
    onOpenChange?: (open: boolean) => void;
    trigger?: Snippet<[{ props: Record<string, unknown> }]>;
    children: Snippet;
  }

  let {
    open = $bindable(false),
    label,
    class: surfaceClass,
    anchor = null,
    side = 'bottom',
    align = 'end',
    sideOffset = 4,
    onOpenChange,
    trigger,
    children,
  }: Props = $props();

  const appLayout = new AppLayout();
  // Zobel: under a finger the menu opens where it was asked for, and the back gesture closes it
  // as it would a sheet.
  const finger = new MediaQuery('(pointer: coarse)');
  let floats = $derived((!appLayout.current || finger.current) && menusFloat());
  let sheet = $derived(!appLayout.current && !floats);
  holdOverlayBack(
    () => open && floats,
    () => {
      open = false;
      onOpenChange?.(false);
    }
  );

  setActionMenuSurface({
    get sheet() {
      return sheet;
    },
    get held() {
      return floats;
    },
    close: () => {
      open = false;
      onOpenChange?.(false);
    },
  });

  let sheetTrigger = $derived({
    type: 'button',
    'aria-haspopup': 'dialog',
    'aria-expanded': open,
    'data-state': open ? 'open' : 'closed',
    onclick: () => {
      open = true;
      onOpenChange?.(true);
    },
  });
</script>

{#if sheet}
  {#if trigger}{@render trigger({ props: sheetTrigger })}{/if}
  {#if open}
    <BottomSheet bind:open {label} closeLabel={i18n.t('timeline.closeMenu')} {onOpenChange}>
      <div class="action-menu-rows" role="menu">{@render children()}</div>
    </BottomSheet>
  {/if}
{:else}
  <DropdownMenu.Root dir={currentDirection()} bind:open {onOpenChange}>
    {#if trigger}
      <DropdownMenu.Trigger>
        {#snippet child({ props })}{@render trigger({ props })}{/snippet}
      </DropdownMenu.Trigger>
    {/if}
    <DropdownMenu.Portal>
      {#if floats && open}
        <!-- Zobel: a tap beside a menu on a phone closes it, and does nothing else. -->
        <div
          class="zobel-menu-catch"
          {...overlayLayer()}
          onpointerdown={(event) => {
            event.preventDefault();
            open = false;
            onOpenChange?.(false);
          }}
        ></div>
      {/if}
      <DropdownMenu.Content
        dir={currentDirection()}
        class={['menu-surface', surfaceClass, floats && 'menu-floats']}
        data-sable="menu"
        {...overlayLayer()}
        customAnchor={anchor}
        aria-label={label}
        side={inlineSide(side)}
        {align}
        {sideOffset}
        collisionPadding={floatPadding(collisionPadding(8), floats)}
        preventScroll={false}
      >
        <div class="menu-scroll-content" {@attach scrollHint}>
          {@render children()}
        </div>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
{/if}

<style>
  .action-menu-rows {
    display: grid;
  }
</style>
