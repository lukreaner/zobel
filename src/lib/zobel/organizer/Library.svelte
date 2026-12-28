<script lang="ts">
  import { page } from '$app/state';
  import { useCoreClient } from '#lib/core/context.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { roomSectionPath } from '#lib/rooms/permalink.js';
  import { saveBytes } from '#lib/platform/files.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { collections, folders } from './books.svelte.js';
  import { say } from './copy.js';
  import { deviceFiles } from './offline.js';
  import SyncHint from './SyncHint.svelte';
  import './organizer.css';

  const core = useCoreClient();
  const rooms = useRoomList();
  const list = $derived(folders());
  let selected = $state('');
  let folder = $derived(
    list.find((f) => f.id === (selected || page.url.searchParams.get('folder'))) || list[0]
  );
  let name = $state('');
  let renameId = $state('');
  let renaming = $derived(!!renameId && renameId === folder?.id);
  let deleteId = $state('');
  let deleting = $derived(!!deleteId && deleteId === folder?.id);
  let query = $state('');
  let links = $derived(
    collections
      .entries()
      .filter(({ value }) => value.type !== 'folder' && value.folder === folder?.id)
  );
  let clips = $derived(
    links
      .flatMap(({ id, value }) => (value.type === 'clip' ? [{ id, ...value }] : []))
      .sort((a, b) => b.at - a.at)
  );
  let media = $derived(
    clips.flatMap((clip) => clip.files.map((file, index) => ({ id: clip.id, index, file })))
  );
  let local = $state.raw<Awaited<ReturnType<typeof deviceFiles>>>();
  let downloaded = $state.raw<string[]>([]);
  let pending = $state(false);
  let error = $state(false);
  let cached = $derived(media.filter((m) => has(m.id, m.index)));
  function has(id: string, index: number) {
    return downloaded.includes(JSON.stringify([id, index]));
  }
  $effect(() => {
    const owner = collections.owner;
    choose('');
    error = false;
    if (!owner) return;
    let active = true;
    let resource: typeof local;
    void deviceFiles(owner)
      .then(async (db) => {
        if (!active) {
          db.close();
          return;
        }
        resource = db;
        const keys = await db.list();
        if (!active) return;
        local = db;
        downloaded = keys.map(([, id, i]) => JSON.stringify([id, i]));
      })
      .catch(() => {
        if (active) error = true;
      });
    return () => {
      active = false;
      resource?.close();
      local = undefined;
      downloaded = [];
    };
  });
  // Remote removals must also drop any local copies, including those from an offline edit.
  $effect(() => {
    const db = local;
    const owner = collections.owner;
    if (!db || !owner) return;
    const obsolete = downloaded.filter((k) => {
      const [id, index] = JSON.parse(k) as [string, number];
      const row = collections.get(id);
      return row?.type !== 'clip' || !row.files[index] || !collections.get(row.folder);
    });
    if (!obsolete.length) return;
    void Promise.all(obsolete.map((k) => db.remove(...(JSON.parse(k) as [string, number]))))
      .then(() => {
        if (local === db) downloaded = downloaded.filter((k) => !obsolete.includes(k));
      })
      .catch(() => {
        error = true;
      });
  });
  function choose(id: string) {
    selected = id;
    deleteId = '';
    renameId = '';
    name = '';
    query = '';
  }
  function submit() {
    if (!name.trim() || (renameId && !renaming)) {
      choose('');
      return;
    }
    const id = renaming && folder ? folder.id : crypto.randomUUID();
    collections.put(id, {
      type: 'folder',
      name: name.trim(),
      created: renaming && folder ? folder.created : Date.now(),
    });
    choose(id);
  }
  function removeFolder() {
    if (!folder || folder.id !== deleteId) return;
    collections.update([folder.id, ...links.map((l) => l.id)].map((id) => [id, null]));
    choose('');
  }
  async function cache(remove = false) {
    const db = local;
    if (!db || pending) return;
    pending = true;
    error = false;
    const owner = collections.owner;
    const idBefore = folder?.id;
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- temporary cache for this download
    const fetched = new Map<string, string[]>();
    for (const { id, index } of media) {
      if (local !== db || owner !== collections.owner || folder?.id !== idBefore) break;
      try {
        const key = JSON.stringify([id, index]);
        if (remove) {
          await db.remove(id, index);
          downloaded = downloaded.filter((k) => k !== key);
        } else if (!has(id, index)) {
          const clip = collections.get(id);
          if (clip?.type !== 'clip') continue;
          // Resolve the original on demand. A media source may contain a file key and
          // therefore never belongs in the collection or a settings backup.
          if (!fetched.has(id)) {
            const items = await core.rpc.timeline.eventItems({
              room_id: clip.room,
              event_ids: [clip.event],
            });
            const c = items.find((item) => item.event_id === clip.event)?.content;
            const parts = c?.kind === 'gallery' ? c.items : c ? [c] : [];
            fetched.set(
              id,
              parts.flatMap((f) => ('source' in f && 'filename' in f ? [f.source] : []))
            );
          }
          const source = fetched.get(id)?.[index];
          if (!source || owner !== collections.owner) throw new Error('Original unavailable');
          const bytes = await core.media.fetchMedia(source, 0, 0, true);
          if (local !== db || owner !== collections.owner || !collections.get(id)) break;
          if (!bytes.length) throw new Error('No media');
          await db.save(id, index, bytes);
          downloaded = [...downloaded, key];
        }
      } catch {
        error = true;
      }
    }
    pending = false;
  }
  async function extract(id: string, index: number, name: string) {
    const db = local;
    if (!db) return;
    try {
      const data = await db.read(id, index);
      if (local === db) await saveBytes(data, name, 'application/octet-stream');
    } catch {
      error = true;
    }
  }
</script>

<div class="z-organizer">
  <SyncHint />
  <form
    class="tools"
    onsubmit={(e) => {
      e.preventDefault();
      submit();
    }}
  >
    <input
      class="grow"
      bind:value={name}
      maxlength="80"
      placeholder={say('folderName')}
      aria-label={say('folderName')}
    />
    <Button type="submit" disabled={!name.trim()}>{say(renaming ? 'update' : 'newFolder')}</Button>
    {#if renaming}<Button variant="ghost" onclick={() => choose(folder?.id ?? '')}>
        {say('cancel')}
      </Button>{/if}
  </form>
  {#if folder}
    <div class="tools">
      {#each list as f (f.id)}<button
          type="button"
          class="pill"
          aria-pressed={f.id === folder.id}
          onclick={() => choose(f.id)}
        >
          {f.name}
        </button>{/each}
    </div>
    <div class="stack sub">
      <div class="tools">
        <h3 class="grow">{folder.name} · {clips.length}</h3>
        <Button
          size="small"
          variant="ghost"
          onclick={() => {
            name = folder?.name ?? '';
            renameId = folder?.id ?? '';
            deleteId = '';
          }}
        >
          {say('rename')}
        </Button>
        <Button
          size="small"
          variant="ghost"
          onclick={() => (deleteId = deleting ? '' : (folder?.id ?? ''))}
        >
          {say(deleting ? 'cancel' : 'delete')}
        </Button>
      </div>
      {#if deleting}
        <p>{say('confirm')}</p>
        <Button onclick={removeFolder}>{say('removeFolder')}</Button>
      {/if}
      <small>{say('calendarHint')}</small>
      {#each links as { id, value } (id)}
        {#if value.type === 'calendar'}
          <div class="tools">
            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- roomSectionPath resolves the route -->
            <a class="grow" href={roomSectionPath(rooms.rooms, value.room)}>{value.title}</a>
            <Button size="small" variant="ghost" onclick={() => collections.put(id, null)}>
              {say('unlink')}
            </Button>
          </div>
        {/if}
      {/each}
      {#if media.length}
        <div class="tools">
          <small class="grow">{say('cached', { done: cached.length, total: media.length })}</small>
          {#if cached.length < media.length}<Button
              size="small"
              disabled={!local || pending}
              onclick={() => void cache()}
            >
              {say('offline')}
            </Button>{/if}
          {#if cached.length}<Button
              size="small"
              variant="ghost"
              disabled={pending}
              onclick={() => void cache(true)}
            >
              {say('free')}
            </Button>{/if}
        </div>
        {#if error}<small role="alert">{say('fileError')}</small>{/if}
      {/if}
    </div>
    {#if clips.length}
      <input
        type="search"
        placeholder={say('search')}
        aria-label={say('search')}
        bind:value={query}
      />
      {#each clips.filter( (c) => [c.text, c.author, rooms.labelFor(c.room), ...c.files.map((f) => f.name)]
            .join(' ')
            .toLowerCase()
            .includes(query.trim().toLowerCase()) ) as c (c.id)}
        <article class="item stack">
          <div class="tools">
            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- roomSectionPath resolves the route -->
            <a class="grow" href={roomSectionPath(rooms.rooms, c.room, c.event)}>
              <strong>{rooms.labelFor(c.room)}</strong>
            </a>
            <small>{c.author} · {new Date(c.at).toLocaleDateString()}</small>
            <Button size="small" variant="ghost" onclick={() => collections.put(c.id, null)}>
              {say('remove')}
            </Button>
          </div>
          <p dir="auto" class="quote">{c.text}</p>
          {#each c.files as file, index (index)}
            {#if has(c.id, index)}
              <button
                type="button"
                class="pill"
                onclick={() => void extract(c.id, index, file.name)}
              >
                ↓ {file.name}
              </button>
            {/if}
          {/each}
        </article>
      {:else}<p>{say('noHits')}</p>{/each}
    {:else}<p class="hint">{say('howCollect')}</p>{/if}
  {:else}
    <p class="hint">{say('howCollect')}</p>
  {/if}
</div>
