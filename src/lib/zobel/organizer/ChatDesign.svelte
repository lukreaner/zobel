<script lang="ts">
  import { useCoreClient } from '#lib/core/context.js';
  import { loadMediaUrl, holdMediaUrl } from '#lib/ui/media-url.js';
  import { glowColor } from '../live-chats/media.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { styles, type Style, readStyle } from './books.svelte.js';
  import { say } from './copy.js';
  import { accentText, bubbleRadius } from './design.js';
  import ChatPattern from './ChatPattern.svelte';
  import SyncHint from './SyncHint.svelte';
  import './organizer.css';
  let { room, avatar }: { room: string; avatar: string | null } = $props();
  const core = useCoreClient();
  const palette = ['#6258bb', '#006b66', '#b6345d', '#b55226', '#315c9e', '#f5d992'];
  const defaults: Style = {
    shape: 'default',
    backdrop: 'default',
    color: palette[0],
    animate: false,
    chime: 'default',
  };
  const shapes = ['default', 'round', 'square', 'leaf'] as const;
  const patterns = ['default', 'aurora', 'dots', 'waves'] as const;
  const tones = ['default', 'bell', 'lightbulb', 'cat', 'silent'] as const;
  let current = $derived(styles.get(room) ?? defaults);
  let failed = $state(false);
  let exchange = $state('');
  let bad = $state(false);
  function put(changes: Partial<Style>) {
    styles.put(room, { ...current, ...changes });
    exchange = '';
    bad = false;
  }
  async function pick() {
    if (!avatar) return;
    const target = room;
    const owner = styles.owner;
    const release = holdMediaUrl(core, avatar, 96, 96);
    failed = false;
    try {
      const image = new Image();
      image.src = await loadMediaUrl(core, avatar, 96, 96);
      await image.decode();
      const rgb = glowColor(null, image);
      if (!rgb) throw new Error('Empty image');
      if (target === room && styles.owner === owner)
        put({
          color:
            '#' +
            rgb
              .split(' ')
              .map((ch) => Number(ch).toString(16).padStart(2, '0'))
              .join(''),
        });
    } catch {
      failed = true;
    } finally {
      release();
    }
  }
</script>

<div class="z-organizer">
  <h3>{say('design')}</h3>
  <div class="preview">
    {#if current.backdrop !== 'default'}<ChatPattern style={current} />{/if}
    <span
      style:background={current.color}
      style:color={accentText(current.color)}
      style:border-radius={bubbleRadius(current.shape) ?? '1.125rem'}
    >
      {say('sample')}
    </span>
  </div>
  <div class="tools">
    {#each palette as color (color)}
      <button
        type="button"
        class="swatch"
        style:background={color}
        style:color={accentText(color)}
        aria-label={color}
        aria-pressed={current.color === color}
        onclick={() => put({ color })}
      >
        {current.color === color ? '✓' : ''}
      </button>
    {/each}
    <input
      type="color"
      aria-label={say('accent')}
      value={current.color}
      onchange={(e) => put({ color: e.currentTarget.value })}
    />
    {#if avatar}<Button size="small" variant="secondary" onclick={() => void pick()}>
        {say('pick')}
      </Button>{/if}
  </div>
  {#if failed}<small role="alert">{say('pickError')}</small>{/if}
  <label class="tools">
    <span class="grow">{say('shape')}</span>
    <select
      value={current.shape}
      onchange={(e) => put({ shape: e.currentTarget.value as Style['shape'] })}
    >
      {#each shapes as s (s)}<option value={s}>{say(s)}</option>{/each}
    </select>
  </label>
  <label class="tools">
    <span class="grow">{say('pattern')}</span>
    <select
      value={current.backdrop}
      onchange={(e) => put({ backdrop: e.currentTarget.value as Style['backdrop'] })}
    >
      {#each patterns as s (s)}<option value={s}>{say(s)}</option>{/each}
    </select>
  </label>
  {#if current.backdrop !== 'default'}
    <label class="check">
      <input
        type="checkbox"
        checked={current.animate}
        onchange={(e) => put({ animate: e.currentTarget.checked })}
      />{say('animate')}
    </label>
  {/if}
  <label class="tools">
    <span class="grow">{say('sound')}</span>
    <select
      value={current.chime}
      onchange={(e) => put({ chime: e.currentTarget.value as Style['chime'] })}
    >
      {#each tones as s (s)}<option value={s}>{say(s)}</option>{/each}
    </select>
  </label>
  <details>
    <summary>{say('shareStyle')}</summary>
    <p class="hint">{say('shareHint')}</p>
    <div class="tools">
      <input
        class="grow"
        aria-label={say('shareStyle')}
        maxlength="500"
        bind:value={exchange}
        onfocus={(e) => e.currentTarget.select()}
      />
      <Button
        size="small"
        variant="ghost"
        onclick={() => {
          exchange = JSON.stringify({ ...current, chime: 'default' });
          bad = false;
        }}
      >
        {say('export')}
      </Button>
      <Button
        size="small"
        disabled={!exchange}
        onclick={() => {
          const s = readStyle(exchange);
          if (s) put({ ...s, chime: current.chime });
          else bad = true;
        }}
      >
        {say('import')}
      </Button>
    </div>
    {#if bad}<small role="alert">{say('badStyle')}</small>{/if}
  </details>
  {#if styles.get(room)}<Button
      variant="secondary"
      onclick={() => {
        styles.put(room, null);
        exchange = '';
      }}
    >
      {say('reset')}
    </Button>{/if}
  <SyncHint />
</div>

<style>
  .preview {
    align-items: center;
    background: var(--surface-var-container);
    border-radius: 1rem;
    display: flex;
    justify-content: end;
    min-height: 6rem;
    overflow: hidden;
    padding: var(--space-400);
    position: relative;
  }

  .preview span {
    max-width: 85%;
    padding: var(--space-200) var(--space-400);
    position: relative;
  }

  .swatch {
    border: 0;
    border-radius: 50%;
    cursor: pointer;
    font-weight: 700;
    height: 2.33rem;
    width: 2.33rem;
  }

  .swatch[aria-pressed='true'] {
    box-shadow: 0 0 0 3px var(--surface-on-container);
    outline: 2px solid currentcolor;
  }
</style>
