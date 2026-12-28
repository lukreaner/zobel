<script lang="ts">
  import { onDestroy } from 'svelte';
  import { currentLocale } from '#lib/i18n.js';
  import { useCoreClient } from '#lib/core/context.js';
  import { useRoomList } from '#lib/rooms/room-list.svelte.js';
  import { roomSectionPath } from '#lib/rooms/permalink.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import { personOf } from '../people/people.svelte.js';
  import { agenda } from './books.svelte.js';
  import { best, wrapped, type Report } from './wrapped.js';
  import { say } from './copy.js';
  import SyncHint from './SyncHint.svelte';
  import './organizer.css';
  const rooms = useRoomList();
  const core = useCoreClient();
  const thisYear = new Date().getFullYear();
  let year = $state(thisYear);
  let month = $state(0);
  let chosen = $derived(agenda.get('stats'));
  let candidates = $derived(
    rooms.rooms.filter((r) => r.state === 'joined' && r.room_kind === 'text')
  );
  let selected = $derived(
    chosen?.type === 'stats'
      ? chosen.rooms.filter((id) => candidates.some((r) => r.room_id === id))
      : []
  );
  let result = $state.raw<Report | null>(null);
  let query = $state('');
  let busy = $state(false);
  let failed = $state(false);
  let done = $state(0);
  let generation = 0;
  function reset() {
    generation++;
    busy = false;
    result = null;
    failed = false;
  }
  onDestroy(reset);
  function select(ids: string[]) {
    reset();
    agenda.put('stats', { type: 'stats', rooms: ids });
  }
  let stamp = $derived(JSON.stringify([agenda.owner, selected, year, month]));
  let reported = $state('');
  let report = $derived(stamp === reported ? result : null);
  async function run() {
    const owner = agenda.owner;
    if (!owner || !selected.length) return;
    const current = ++generation;
    const key = stamp;
    const alive = () => generation === current && key === stamp;
    busy = true;
    result = null;
    failed = false;
    done = 0;
    try {
      const data = await wrapped(
        core.rpc,
        owner,
        selected,
        year,
        month,
        (id) => personOf(id)?.rooms[0] ?? id,
        alive,
        (n) => (done = n)
      );
      if (alive()) {
        reported = key;
        result = data;
      }
    } catch {
      if (alive()) failed = true;
    } finally {
      if (current === generation) busy = false;
    }
  }
</script>

<div class="z-organizer">
  <p class="hint">{say('wrappedHint')}</p>
  <div class="tools">
    <select aria-label={say('year')} bind:value={year} onchange={reset}>
      {#each Array.from({ length: thisYear - 2013 }, (_, i) => thisYear - i) as y (y)}<option
          value={y}
        >
          {y}
        </option>{/each}
    </select>
    <select class="grow" aria-label={say('month')} bind:value={month} onchange={reset}>
      <option value={0}>{say('wholeYear')}</option>
      {#each Array.from({ length: 12 }, (_, i) => i + 1) as m (m)}
        <option value={m}>
          {new Date(year, m - 1).toLocaleDateString(currentLocale(), { month: 'long' })}
        </option>
      {/each}
    </select>
  </div>
  <details class="stack sub">
    <summary>{say('chooseRooms', { count: selected.length })}</summary>
    <div class="tools item">
      <input
        class="grow"
        type="search"
        aria-label={say('search')}
        placeholder={say('search')}
        bind:value={query}
      />
      <Button size="small" variant="ghost" onclick={() => select(candidates.map((r) => r.room_id))}>
        {say('all')}
      </Button>
      <Button size="small" variant="ghost" onclick={() => select([])}>{say('none')}</Button>
    </div>
    <div class="limit">
      {#each candidates.filter((r) => r.display_name
          .toLowerCase()
          .includes(query.toLowerCase())) as room (room.room_id)}
        <label class="check">
          <input
            type="checkbox"
            checked={selected.includes(room.room_id)}
            onchange={(e) =>
              select(
                e.currentTarget.checked
                  ? [...selected, room.room_id]
                  : selected.filter((id) => id !== room.room_id)
              )}
          />{room.display_name}
        </label>
      {/each}
    </div>
  </details>
  <SyncHint />
  {#if busy}
    <Button variant="secondary" onclick={reset}>{say('cancel')} · {done}</Button>
  {:else}
    <Button disabled={!selected.length} onclick={() => void run()}>{say('create')}</Button>
  {/if}
  {#if failed}<small role="alert">{say('scanError')}</small>{/if}
  {#if report && report.seen.size}
    {const hour = $derived(report.hours.indexOf(Math.max(...report.hours)))}
    {const peak = $derived(best(report.days, 1)[0])}
    <section class="night">
      <h2>Zobel Wrapped · {year}</h2>
      <strong class="total">{report.seen.size.toLocaleString(currentLocale())}</strong>
      <p>{say('balance', { sent: report.sent, received: report.received })}</p>
      <div class="bars" aria-hidden="true">
        {#each report.hours as count, i (i)}
          <div
            class={{ peak: i === hour }}
            style:height={Math.max(3, (100 * count) / Math.max(...report.hours)) + '%'}
            style:animation-delay={i * 18 + 'ms'}
          ></div>
        {/each}
      </div>
      <div class="axis">
        <span>00</span><span>06</span><span>12</span><span>18</span><span>24</span>
      </div>
      <p>
        {say('peak', {
          hour,
          day: new Date(peak[0] + 'T12:00:00').toLocaleDateString(currentLocale()),
          count: peak[1],
        })}
      </p>
    </section>
    <h3>{say('top')}</h3>
    {#each best(report.chats, 5) as [id, n] (id)}
      <div class="tools"><strong class="grow">{rooms.labelFor(id)}</strong>{n}</div>
      <div class="meter" style:width={(100 * n) / report.seen.size + '%'}></div>
    {/each}
    {#if report.emoji.size}<h3>{say('emojis')}</h3>
      <div class="tools">
        {#each best(report.emoji, 6) as [emoji, n] (emoji)}<span class="token">
            {emoji} × {n}
          </span>{/each}
      </div>{/if}
    {#if report.words.size}<h3>{say('words')}</h3>
      <div class="tools">
        {#each best(report.words, 8) as [word, n] (word)}<span>{word} · {n}</span>{/each}
      </div>{/if}
    {#if report.voices}<p>
        {say('voices', { count: report.voices, minutes: Math.round(report.seconds / 6) / 10 })}
      </p>{/if}
    {#if report.photo}
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- roomSectionPath resolves the route -->
      <a href={roomSectionPath(rooms.rooms, report.photo.room, report.photo.event)}>
        {say('photo', { count: report.photo.count })}
      </a>{/if}
    <small>{say('coverage')}</small>
  {:else if report}<p>{say('noHits')}</p>{/if}
</div>

<style>
  .night {
    background:
      radial-gradient(ellipse at 90% 100%, oklch(39% 0.125 306deg), transparent 70%),
      oklch(22% 0.056 275deg);
    border-radius: 1.55rem;
    color: white;
    padding: clamp(var(--space-400), 5vw, var(--space-700));
  }

  .night h2 {
    color: oklch(94% 0.07 173deg);
  }

  .total {
    display: block;
    font-size: clamp(var(--font-size-display), 10vw, 4.6rem);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.045em;
  }

  .bars {
    align-items: end;
    display: flex;
    gap: 1%;
    height: 7rem;
    margin-top: var(--space-400);
  }

  .bars div,
  .meter {
    background: var(--primary-main);
    border-radius: 1rem;
    height: 0.36rem;
  }

  .bars div {
    background: oklch(80% 0.113 291deg);
    flex: 1;
    transform-origin: bottom;
  }

  .bars .peak {
    background: oklch(90% 0.13 170deg);
  }

  .axis {
    display: flex;
    font-size: var(--font-size-small);
    justify-content: space-between;
    margin-block: var(--space-200) var(--space-400);
  }

  .token {
    font-size: var(--font-size-heading);
  }

  @media (prefers-reduced-motion: no-preference) {
    .bars div {
      animation: rise 0.45s backwards ease-out;
    }
  }

  @keyframes rise {
    from {
      transform: scaleY(0.04);
    }
  }
</style>
