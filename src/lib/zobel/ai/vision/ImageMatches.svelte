<script lang="ts">
  import type { SearchFilter } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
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
    if (!text || !supportsFilter(settings)) return;
    const service = imageSearch();
    if (!service) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      pending = true;
      void service
        .search(text, settings, controller.signal)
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

{#if pending || failed}
  <p role="status">{i18n.t(failed ? 'zobel.vision.searchError' : 'zobel.vision.searching')}</p>
{:else if visible.length}
  <section class="matches">
    <h2>{i18n.t('zobel.vision.matches', { count: visible.length })}</h2>
    <div class="pictures">
      {#each visible.slice(0, limit) as row (row.key)}
        {@const label = rooms.labelFor(row.room)}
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
            style="width:100%;height:100%;object-fit:cover"
            freeze
          />
          <span>{label}</span>
        </button>
      {/each}
    </div>
    {#if visible.length > limit}
      <Button size="small" variant="ghost" onclick={() => (limit += 12)}
        >{i18n.t('zobel.vision.more')}</Button
      >
    {/if}
  </section>
{/if}

<style>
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
  }
  .picture span {
    background: linear-gradient(transparent, rgb(0 0 0 / 80%));
    bottom: 0;
    color: white;
    font-size: 0.75rem;
    inset-inline: 0;
    overflow: hidden;
    padding: 1.25rem 0.4rem 0.4rem;
    position: absolute;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
