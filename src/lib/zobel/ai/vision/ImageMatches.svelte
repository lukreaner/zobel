<script lang="ts">
  import type { SearchFilter } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import ImagesIcon from 'phosphor-svelte/lib/ImagesIcon';
  import IconButton from '#lib/ui/primitives/IconButton.svelte';
  import MediaImage from '#lib/ui/MediaImage.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { visibleRoom, supportsFilter, type Picture } from './catalogue';
  import { imageSearch, vision } from './search.svelte.js';

  let {
    query,
    filter,
    onOpen,
  }: { query: string; filter: SearchFilter; onOpen: (room: string, event: string) => void } =
    $props();
  const rooms = useRoomList();
  let hits = $state.raw<Picture[]>([]);
  let pending = $state(false);
  let failed = $state(false);
  let limit = $state(6);
  let fileInput = $state<HTMLInputElement>();
  let invalid = $state(false);
  let picked = $state.raw<{ source: File | Picture; scope: string } | null>(null);
  const scope = $derived(JSON.stringify([query, filter]));
  const source = $derived(picked?.scope === scope ? picked.source : null);
  const name = $derived(source && ('key' in source ? source.content.filename : source.name));
  function choose(candidate: File | Picture) {
    invalid =
      !('key' in candidate) &&
      (candidate.size > 12 * 1024 * 1024 || !candidate.type.startsWith('image/'));
    picked = invalid ? null : { source: candidate, scope };
  }
  const visible = $derived(hits.filter((row) => visibleRoom(rooms.byId(row.room))));
  // Don't restart inference on every room list update.
  const parameters = $derived(JSON.stringify(filter));
  $effect(() => {
    const text = query.trim();
    const settings = JSON.parse(parameters) as SearchFilter;
    void vision.revision;
    void vision.sensitivity;
    hits = [];
    limit = 6;
    pending = false;
    failed = false;
    const selected = source;
    if ((!selected && (!text || !vision.text)) || !supportsFilter(settings)) return;
    const service = imageSearch();
    if (!service) return;
    const controller = new AbortController();
    pending = true;
    const timer = setTimeout(() => {
      const request = selected
        ? service.similar(selected, settings, controller.signal)
        : service.search(text, settings, controller.signal);
      void request
        .then((result) => {
          if (!controller.signal.aborted) hits = result;
        })
        .catch(() => {
          if (!controller.signal.aborted) failed = true;
        })
        .finally(() => {
          if (!controller.signal.aborted) pending = false;
        });
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });
</script>

{#if supportsFilter(filter)}
  {#if source && name}
    <div class="picked">
      <strong>{i18n.t('zobel.ocr.similarTo', { name })}</strong>
      <Button size="small" variant="ghost" onclick={() => (picked = null)}>
        {i18n.t('zobel.ocr.back')}
      </Button>
    </div>
  {:else if vision.image}
    <div class="picker">
      <input
        type="file"
        hidden
        bind:this={fileInput}
        accept="image/*"
        onchange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) choose(file);
          event.currentTarget.value = '';
        }}
      />
      <Button size="small" variant="ghost" onclick={() => fileInput?.click()}>
        <ImagesIcon aria-hidden="true" />
        {i18n.t('zobel.ocr.pickImage')}
      </Button>
      {#if invalid}<span role="alert">{i18n.t('zobel.ocr.invalidImage')}</span>{/if}
    </div>
  {/if}
{/if}
{#if pending || failed}
  <p role="status">{i18n.t(failed ? 'zobel.vision.searchError' : 'zobel.vision.searching')}</p>
{:else if visible.length}
  <section class="matches">
    <h2>{i18n.t('zobel.vision.matches', { count: visible.length })}</h2>
    <div class="pictures">
      {#each visible.slice(0, limit) as row (row.key)}
        {const label = $derived(rooms.labelFor(row.room))}
        <div class="cell">
          <button
            type="button"
            class="picture"
            title={row.content.filename}
            aria-label={label + ' · ' + row.content.filename}
            onclick={() => onOpen(row.room, row.event)}
          >
            <MediaImage
              source={row.content.thumbnail ?? row.content.source}
              alt=""
              width={192}
              height={192}
              class="privacy-media"
              style="height:100%;object-fit:cover;width:100%"
              freeze
            />
            <span>{label}</span>
          </button>
          <IconButton
            class="similar"
            size="small"
            variant="ghost"
            label={i18n.t('zobel.ocr.similar') + ' · ' + row.content.filename}
            onclick={() => choose(row)}
          >
            <ImagesIcon />
          </IconButton>
        </div>
      {/each}
    </div>
    {#if visible.length > limit}
      <Button size="small" variant="ghost" onclick={() => (limit += 12)}>
        {i18n.t('zobel.vision.more')}
      </Button>
    {/if}
  </section>
{:else if source}
  <p role="status">{i18n.t('zobel.ocr.similarNone')}</p>
{/if}

<style>
  .picker,
  .picked {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    font-size: var(--font-size-label);
    gap: var(--space-100);
    margin-block-end: var(--space-150);
    overflow-wrap: anywhere;
  }

  .cell {
    display: grid;
    min-width: 0;
    position: relative;
  }

  .cell :global(.similar) {
    background: color-mix(in srgb, black 65%, transparent);
    border-radius: 50%;
    color: white;
    inset-block-start: var(--space-100);
    inset-inline-end: var(--space-100);
    position: absolute;
  }

  .matches {
    display: grid;
    gap: var(--space-150);
    margin-block-end: var(--space-300);
  }

  h2 {
    font-size: var(--font-size-label);
    margin: 0;
  }

  .pictures {
    display: grid;
    gap: var(--space-100);
    grid-template-columns: repeat(auto-fill, minmax(min(6rem, 100%), 1fr));
  }

  .picture {
    aspect-ratio: 1;
    border: 0;
    border-radius: 0.75rem;
    cursor: pointer;
    overflow: hidden;
    padding: 0;
    position: relative;
    width: 100%;
  }

  .picture span {
    background: linear-gradient(transparent, color-mix(in srgb, black 80%, transparent));
    bottom: 0;
    color: white;
    font-size: var(--font-size-small);
    inset-inline: 0;
    overflow: hidden;
    padding: var(--space-500) var(--space-150) var(--space-150);
    position: absolute;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
