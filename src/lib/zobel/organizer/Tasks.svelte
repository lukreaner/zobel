<script lang="ts">
  import { useCoreClient } from '#lib/core/context.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { roomSectionPath } from '#lib/rooms/permalink.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { personOf, isWithOne } from '../people/people.svelte.js';
  import { agenda, lanes, tasks, taskKey, type Task, type Lane } from './books.svelte.js';
  import { say } from './copy.js';
  import { scanTasks } from './suggestions.js';
  import SyncHint from './SyncHint.svelte';
  import './organizer.css';
  const rooms = useRoomList();
  const core = useCoreClient();
  let lane = $state<Lane | 'all'>('all');
  const filters = ['all', ...lanes] as const;
  let list = $derived(tasks());
  let loading = $state(false);
  let failed = $state(false);
  let proposed = $state.raw<Task[] | null>(null);
  let show = $derived(proposed?.filter((t) => !agenda.get(taskKey(t.event))));
  let note = $state('');
  let room = $state('');
  let candidates = $derived(
    rooms.rooms.filter((r) => r.state === 'joined' && r.room_kind === 'text')
  );
  let open = $state(false);
  function answered(task: Task) {
    const others = personOf(task.room)?.rooms ?? [task.room];
    return others.some((id) => {
      const last = rooms.byId(id)?.latest_event;
      return last && !last.own && (last.timestamp ?? 0) > task.at;
    });
  }
  async function scan() {
    const owner = agenda.owner;
    if (!owner) return;
    failed = false;
    loading = true;
    try {
      const data = await scanTasks(
        core.rpc,
        owner,
        candidates.map((r) => r.room_id),
        candidates.filter(isWithOne).map((r) => r.room_id)
      );
      if (owner === agenda.owner) proposed = data;
    } catch {
      failed = true;
    } finally {
      loading = false;
    }
  }
  function finish(id: string, at: number) {
    agenda.put(id, at > Date.now() - 7 * 86400000 ? { type: 'dismissed', at } : null);
  }
  function makeNote() {
    if (!room || !note.trim()) return;
    agenda.put(crypto.randomUUID(), {
      type: 'task',
      lane: 'next',
      event: '',
      room,
      author: '',
      note: note.trim(),
      text: '',
      at: Date.now(),
    });
    note = '';
    open = false;
    lane = 'next';
  }
</script>

<div class="z-organizer">
  <SyncHint />
  <select class="compact-filter" aria-label={say('inbox')} bind:value={lane}>
    {#each filters as key (key)}
      <option value={key}>
        {say(key)} · {list.filter((t) => key === 'all' || t.lane === key).length}
      </option>
    {/each}
  </select>
  <div class="tools wide-filter">
    {#each filters as key (key)}
      <button type="button" class="pill" aria-pressed={lane === key} onclick={() => (lane = key)}>
        {say(key)} · {list.filter((t) => key === 'all' || t.lane === key).length}
      </button>
    {/each}
  </div>
  <div class="stack">
    {#each list.filter((t) => lane === 'all' || lane === t.lane) as t (t.id)}
      <article class="item stack">
        <div class="tools">
          <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- roomSectionPath resolves the route -->
          <a class="grow" href={roomSectionPath(rooms.rooms, t.room, t.event || null)}>
            <strong>{rooms.labelFor(t.room)}</strong>
          </a>
          <small>{new Date(t.at).toLocaleDateString()}</small>
        </div>
        {#if t.text}<blockquote class="quote" dir="auto">{t.text}</blockquote>{/if}
        {#if t.note}<strong dir="auto">{t.note}</strong>{/if}
        {#if t.lane === 'waiting' && answered(t)}<small>{say('answerReceived')}</small>{/if}
        <div class="tools">
          <select
            class="grow"
            aria-label={say('move')}
            value={t.lane}
            onchange={(event) => {
              const { id, ...rest } = t;
              agenda.put(id, { ...rest, lane: event.currentTarget.value as Lane });
            }}
          >
            {#each lanes as key (key)}<option value={key}>{say(key)}</option>{/each}
          </select>
          <Button size="small" onclick={() => finish(t.id, t.at)}>{say('done')}</Button>
        </div>
      </article>
    {:else}<p class="hint">{say('howTrack')}</p>{/each}
  </div>
  <Button variant="secondary" onclick={() => (open = !open)}>
    {say(open ? 'cancel' : 'newNote')}
  </Button>
  {#if open}
    <form
      class="stack sub"
      onsubmit={(e) => {
        e.preventDefault();
        makeNote();
      }}
    >
      <select aria-label={say('chooseRoom')} bind:value={room}>
        <option value="">{say('chooseRoom')}</option>
        {#each candidates as r (r.room_id)}<option value={r.room_id}>
            {r.display_name}
          </option>{/each}
      </select>
      <input maxlength="400" placeholder={say('note')} aria-label={say('note')} bind:value={note} />
      <Button type="submit" disabled={!room || !note.trim()}>{say('next')}</Button>
    </form>
  {/if}
  <div class="stack sub">
    <h3>{say('suggestions')}</h3>
    <p class="hint">{say('suggestHint')}</p>
    <Button disabled={loading} onclick={() => void scan()}>
      {say(loading ? 'loading' : 'detect')}
    </Button>
    {#if failed}<small role="alert">{say('scanError')}</small>{/if}
    {#if show}
      {#each show as t (t.event)}
        <article class="stack item">
          <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- roomSectionPath resolves the route -->
          <a href={roomSectionPath(rooms.rooms, t.room, t.event)}>
            {rooms.labelFor(t.room)} · {say(t.lane)}
          </a>
          <p dir="auto">{t.text}</p>
          <div class="tools">
            <Button size="small" onclick={() => agenda.put(taskKey(t.event), t)}>
              {say('track')}
            </Button>
            <Button size="small" variant="ghost" onclick={() => finish(taskKey(t.event), t.at)}>
              {say('dismiss')}
            </Button>
          </div>
        </article>
      {:else}<small>{say('noHits')}</small>{/each}
    {/if}
  </div>
</div>

<style>
  @media (width >= 40rem) {
    .compact-filter {
      display: none;
    }
  }

  @media (width < 40rem) {
    .z-organizer .wide-filter {
      display: none;
    }
  }
</style>
