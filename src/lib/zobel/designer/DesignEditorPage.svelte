<!--
  The design editor as a page of its own (`/design`, `/design?id=<theme>` to edit one), over the
  whole window: in Sable's settings it had to share their narrow column and scroll with them.
  Closing goes back to the settings it is opened from.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { i18n } from '#lib/i18n.js';
  import { preferences } from '#lib/settings/preferences.svelte.js';
  import { resolveTheme } from '#lib/settings/theme.js';

  import { newDesign, type Design } from './design.js';
  import { storedDesigns } from './designs.svelte.js';
  import DesignEditor from './DesignEditor.svelte';
  import { toBody } from '../portal.js';

  const id = page.url.searchParams.get('id');
  const stored = id === null ? undefined : storedDesigns().find((entry) => entry.id === id);

  function fresh(): Design {
    const dark =
      typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
    return newDesign(resolveTheme(preferences.theme, dark), i18n.t('zobel.designer.untitled'));
  }

  const design = stored?.design ?? fresh();

  /**
   * Back to the settings it is opened from. Not `history.back()`: in the desktop app the entry
   * before may be one the app skips or rewrites when it starts, and the page stayed open.
   */
  function close(): void {
    void goto(resolve('/(app)/settings/[section]', { section: 'appearance' }), {
      replaceState: true,
    });
  }
</script>

<div class="zobel-design-page" {@attach toBody}>
  <div class="scroller">
    <div class="column">
      <DesignEditor id={stored ? stored.id : null} {design} onclose={close} />
    </div>
  </div>
</div>

<style>
  .zobel-design-page {
    background: var(--bg-container);
    color: var(--bg-on-container);
    display: flex;
    flex-direction: column;
    inset: 0;
    padding-block-start: var(--safe-top, 0px);
    position: fixed;
    z-index: var(--layer-dialog, 50);
  }

  .scroller {
    flex: 1;
    min-height: 0;
    overflow: hidden auto;
    overscroll-behavior: contain;
    padding-block-end: max(var(--space-400), var(--safe-bottom, 0px));
  }

  .column {
    box-sizing: border-box;
    margin-inline: auto;
    max-width: 52rem;
    padding-inline: var(--page-gutter, var(--space-400));
  }
</style>
