<script lang="ts">
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { currentLocale, i18n } from '#lib/i18n.js';
  import { isComposingKey } from '#lib/ui/shortcuts/binding.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { networkName } from '../people/network.js';
  import { agenda, type Quiet } from './books.svelte.js';
  import { active, activate, overrides, profiles, quietState } from './quiet.svelte.js';
  import { say } from './copy.js';
  import SyncHint from './SyncHint.svelte';
  import './organizer.css';

  const rooms = useRoomList();
  const presets = ['work', 'evening', 'gaming', 'sleep', 'holiday'] as const;
  const switches = ['mentions', 'direct', 'calls', 'repeat', 'hide'] as const;
  const weekdays = [1, 2, 3, 4, 5, 6, 0];
  const pageSize = 40;
  const stored = $derived(profiles());
  let limit = $state(pageSize);
  let owner = $state<string | null>(null);
  // A fresh preview must not move choices under the pointer during editing.
  interface Choice {
    room_id: string;
    display_name: string;
    network: string;
    space: boolean;
  }
  let draft = $state<Quiet | null>(null);
  let editing = $state('');
  let query = $state('');
  let candidates = $state.raw<Choice[]>([]);
  const matches = $derived.by(() => {
    const filter = query.trim().toLowerCase();
    return candidates.filter((r) => !filter || r.display_name.toLowerCase().includes(filter));
  });
  let networks = $derived([
    ...new Set([
      ...candidates.flatMap((r) => (r.network ? [r.network] : [])),
      ...(draft?.networks ?? []),
    ]),
  ]);
  let rule = $derived(active());
  let override = $derived(overrides());
  let duration = $state(60);
  function weekday(day: number) {
    return new Date(2024, 0, 7 + day).toLocaleDateString(currentLocale(), { weekday: 'short' });
  }

  function begin(id = '', existing?: Quiet) {
    editing = id;
    owner = agenda.owner;
    query = '';
    limit = pageSize;
    const selected = [...new Set([...(existing?.muted ?? []), ...(existing?.allowed ?? [])])];
    const joined = rooms.rooms
      .filter((r) => r.state === 'joined')
      .map((room): Choice => ({
        room_id: room.room_id,
        display_name: room.display_name,
        space: room.room_kind === 'space',
        network: room.room_kind === 'space' ? '' : networkName(room),
      }));
    // A synchronized rule may refer to a room that is no longer joined.
    // Keep that choice visible and removable instead of silently targeting it.
    const known = new Set(joined.map((r) => r.room_id));
    const missing = selected
      .filter((id) => !known.has(id))
      .map((room_id) => ({
        room_id,
        display_name: room_id,
        network: '',
        space: false,
      }));
    candidates = [...missing, ...joined];
  }

  $effect(() => {
    if (owner !== agenda.owner || (editing && agenda.get(editing)?.type !== 'quiet')) {
      draft = null;
      editing = '';
      candidates = [];
    }
  });

  function preset(key: (typeof presets)[number]) {
    const [from, until] = {
      work: ['09:00', '17:00'],
      evening: ['17:00', '22:00'],
      gaming: ['19:00', '23:00'],
      sleep: ['22:00', '07:00'],
      holiday: ['00:00', '00:00'],
    }[key];
    begin();
    draft = {
      type: 'quiet',
      name: say(key),
      from,
      until,
      days: key === 'work' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 0],
      scheduled: key !== 'holiday' && key !== 'gaming',
      allowed: [],
      muted: [],
      networks: [],
      calls: key !== 'sleep',
      direct: key === 'evening',
      mentions: key === 'work',
      repeat: true,
      hide: false,
    };
  }
  function save() {
    if (!draft || owner !== agenda.owner || !draft.name.trim()) return;
    if (draft.scheduled && (!draft.from || !draft.until || !draft.days.length)) return;
    if (editing && agenda.get(editing)?.type !== 'quiet') return;
    const id = editing || 'quiet:' + crypto.randomUUID();
    agenda.put(id, {
      ...draft,
      from: draft.from || '00:00',
      until: draft.until || '00:00',
      name: draft.name.trim(),
    });
    draft = null;
  }
</script>

<div class="z-organizer" id="zobel-quiet">
  <h3>{say('quiet')}</h3>
  <p class="hint">{say('quietHint')}</p>
  {#if rule || (override && override.until > quietState.now)}
    <div class="tools sub">
      <strong class="grow">
        {rule?.profile.name ?? say('paused')}{#if override && override.until > quietState.now}
          · {new Date(override.until).toLocaleString(currentLocale())}{/if}
      </strong>
      {#if rule}<Button variant="secondary" size="small" onclick={() => activate('', 60)}>
          {say('pause')}
        </Button>{/if}
      {#if override && override.until > quietState.now}
        <Button size="small" onclick={() => agenda.put('focus', null)}>{say('auto')}</Button>
      {/if}
    </div>
  {/if}
  {#if !draft}
    {#if stored.length}
      <label class="tools">
        {say('duration')}
        <select bind:value={duration}>
          {#each [15, 30, 60, 120, 240, 480, 1440, 10080] as n (n)}<option value={n}>
              {n < 60 ? n + ' min' : n < 1440 ? n / 60 + ' h' : say('days', { count: n / 1440 })}
            </option>{/each}
        </select>
      </label>
    {/if}
    {#each stored as { id, profile } (id)}
      <div class="tools item">
        <div class="grow stack">
          <strong>{profile.name}</strong><small>
            {#if profile.scheduled}
              {profile.from} – {profile.until} · {weekdays
                .filter((d) => profile.days.includes(d))
                .map(weekday)
                .join(' ')}
            {:else}
              {say('manual')}
            {/if}
          </small>
        </div>
        <Button
          size="small"
          variant="ghost"
          onclick={() => {
            begin(id, profile);
            draft = {
              ...profile,
              days: [...profile.days],
              muted: [...profile.muted],
              allowed: [...profile.allowed],
              networks: [...profile.networks],
            };
          }}
        >
          {say('edit')}
        </Button>
        <Button size="small" onclick={() => activate(id, duration)}>{say('activate')}</Button>
      </div>
    {/each}
    <strong>{say('preset')}</strong>
    <div class="tools">
      {#each presets as key (key)}<button type="button" class="pill" onclick={() => preset(key)}>
          {say(key)}
        </button>{/each}
    </div>
  {:else}
    <form
      class="stack sub"
      onsubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label class="stack">
        {say('name')}<input bind:value={draft.name} maxlength="50" required />
      </label>
      <label class="check">
        <input type="checkbox" bind:checked={draft.scheduled} />{say('scheduled')}
      </label>
      {#if draft.scheduled}
        <div class="times">
          <label class="stack">
            {say('from')}<input type="time" required bind:value={draft.from} />
          </label>
          <label class="stack">
            {say('until')}<input type="time" required bind:value={draft.until} />
          </label>
        </div>
        <div class="tools">
          {#each weekdays as day (day)}
            <label class="check">
              <input type="checkbox" value={day} bind:group={draft.days} />{weekday(day)}
            </label>
          {/each}
        </div>
        <small>{say('hoursHint')}</small>
      {/if}
      <h3>{say('exceptions')}</h3>
      {#each switches as key (key)}
        <label class="check">
          <input
            type="checkbox"
            disabled={key === 'repeat' && draft.calls}
            bind:checked={draft[key]}
          />{say(key)}
        </label>
      {/each}
      <h3>{say('sources')}</h3>
      <small>{say('scopeHint')}</small>
      <div class="tools">
        {#each networks as network (network)}
          <label class="check">
            <input type="checkbox" value={network} bind:group={draft.networks} />{network}
          </label>
        {/each}
      </div>
      <input
        type="search"
        bind:value={query}
        oninput={() => {
          limit = pageSize;
        }}
        onkeydown={(event) => {
          if (isComposingKey(event)) return;
          if (event.key === 'Enter') event.preventDefault();
        }}
        aria-label={say('search')}
        placeholder={say('search')}
      />
      <div class="limit">
        {#each matches.slice(0, limit) as r (r.room_id)}
          <div class="tools item">
            <span class="grow">
              {r.display_name} <small>{r.space ? 'Space' : r.network}</small>
            </span>
            <select
              aria-label={r.display_name}
              value={draft.allowed.includes(r.room_id)
                ? 'allowed'
                : draft.muted.includes(r.room_id)
                  ? 'muted'
                  : ''}
              onchange={(e) => {
                if (!draft) return;
                const key = e.currentTarget.value;
                draft.allowed = draft.allowed.filter((id) => id !== r.room_id);
                draft.muted = draft.muted.filter((id) => id !== r.room_id);
                if (key === 'allowed' || key === 'muted') draft[key].push(r.room_id);
              }}
            >
              <option value="">{say('default')}</option><option value="allowed">
                {say('allow')}
              </option><option value="muted">{say('mute')}</option>
            </select>
          </div>
        {/each}
        {#if matches.length > limit}
          <Button
            type="button"
            size="small"
            variant="secondary"
            onclick={() => (limit += pageSize)}
          >
            {i18n.t('common.loadMore')}
          </Button>
        {/if}
      </div>
      <div class="tools">
        <Button
          type="submit"
          disabled={!draft.name.trim() || (draft.scheduled && !draft.days.length)}
        >
          {say('update')}
        </Button>
        <Button type="button" variant="ghost" onclick={() => (draft = null)}>
          {say('cancel')}
        </Button>
        {#if editing}<Button
            type="button"
            variant="ghost"
            onclick={() => {
              if (owner !== agenda.owner) return;
              if (override?.id === editing)
                agenda.update([
                  [editing, null],
                  ['focus', null],
                ]);
              else agenda.put(editing, null);
              draft = null;
            }}
          >
            {say('delete')}
          </Button>{/if}
      </div>
    </form>
  {/if}
  <SyncHint />
</div>

<style>
  #zobel-quiet,
  #zobel-quiet .stack {
    grid-template-columns: minmax(0, 1fr);
  }

  #zobel-quiet .check {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .times {
    display: grid;
    gap: var(--space-200);
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr));
  }

  input,
  select {
    box-sizing: border-box;
    min-width: 0;
  }
</style>
