<script lang="ts">
  import { on } from 'svelte/events';
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import CalendarDotsIcon from 'phosphor-svelte/lib/CalendarDotsIcon';
  import ClockCounterClockwiseIcon from 'phosphor-svelte/lib/ClockCounterClockwiseIcon';
  import ShuffleIcon from 'phosphor-svelte/lib/ShuffleIcon';
  import SparkleIcon from 'phosphor-svelte/lib/SparkleIcon';
  import UsersIcon from 'phosphor-svelte/lib/UsersIcon';
  import XIcon from 'phosphor-svelte/lib/XIcon';
  import EyeSlashIcon from 'phosphor-svelte/lib/EyeSlashIcon';
  import ArrowUpRightIcon from 'phosphor-svelte/lib/ArrowUpRightIcon';
  import ArrowLeftIcon from 'phosphor-svelte/lib/ArrowLeftIcon';
  import LockSimpleIcon from 'phosphor-svelte/lib/LockSimpleIcon';
  import type { RoomListItemView, Rpc } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import { currentLanguage } from '#lib/language.svelte.js';
  import { readJson, scopedKey, writeJson } from '#lib/platform/local-json.js';
  import { roomSectionPath } from '#lib/rooms/permalink.js';
  import AppPageShell from '#lib/ui/primitives/AppPageShell.svelte';
  import {
    calendarDay,
    collect,
    contacts,
    dateKey,
    parseChoices,
    type Chapter,
    type Choices,
    type Trip,
  } from './album';
  import Dusk from './Dusk.svelte';

  let {
    owner,
    rpc,
    rooms,
    active,
  }: {
    owner: string;
    rpc: Rpc;
    rooms: readonly RoomListItemView[];
    active: () => string | undefined;
  } = $props();

  const key = $derived('zobel-time-travel-v1.' + owner);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  let picked = $state(dateKey(yesterday));
  let choices = $state.raw<Choices>({ people: [], hidden: [] });
  let ignored = $state.raw<string[]>([]);
  let mode = $state<Trip['mode']>('anniversary');
  let status = $state<'opening' | 'blocked' | 'ready' | 'loading' | 'failed' | 'done'>('opening');
  let editing = $state(false);
  let storageError = $state(false);
  let query = $state('');
  let chapters = $state.raw<Chapter[]>([]);
  let generation = 0;
  let alive = true;

  const people = $derived(contacts(rooms, owner, ignored));
  const selected = $derived(people.filter((p) => choices.people.includes(p.id)));
  const matches = $derived(
    query.trim()
      ? people
          .filter(
            (p) =>
              !choices.people.includes(p.id) &&
              (p.name + ' ' + p.id).toLowerCase().includes(query.trim().toLowerCase())
          )
          .slice(0, 8)
      : []
  );
  const available = $derived.by(() => {
    const allowed = new Map(selected.map((person) => [person.id, person]));
    return chapters
      .map(({ day, moments }) => ({
        day,
        moments: moments.filter(
          (m) =>
            allowed.get(m.person)?.rooms.includes(m.room_id) && !choices.hidden.includes(m.event_id)
        ),
      }))
      .filter((chapter) => chapter.moments.length);
  });
  const locale = $derived(currentLanguage() || 'en');
  const shortDate = $derived(new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }));
  const fullDate = $derived(new Intl.DateTimeFormat(locale, { dateStyle: 'long' }));
  const time = $derived(new Intl.DateTimeFormat(locale, { timeStyle: 'short' }));
  const valid = $derived(
    mode !== 'date' ||
      Boolean(calendarDay(picked) && picked <= dateKey(yesterday) && picked >= '1970-01-02')
  );
  const ready = $derived(status !== 'opening' && status !== 'blocked');

  function reset() {
    generation++;
    chapters = [];
    status = 'ready';
  }

  function save(next: Choices) {
    choices = next;
    writeJson(key, next);
    storageError = JSON.stringify(readJson(key, parseChoices, null)) !== JSON.stringify(next);
  }
  function changePerson(id: string, include: boolean) {
    reset();
    query = '';
    save({
      ...choices,
      people: include ? [...choices.people, id] : choices.people.filter((person) => person !== id),
    });
    editing = true;
  }
  function hide(id: string) {
    save({ ...choices, hidden: [...choices.hidden, id] });
    chapters = available;
  }

  async function open() {
    const ticket = ++generation;
    status = 'opening';
    chapters = [];
    query = '';
    choices = readJson(key, parseChoices, { people: [], hidden: [] });
    try {
      const latest = await rpc.account.ignoredUsers();
      if (ticket !== generation || !alive || active() !== owner) return;
      ignored = latest;
      editing = selected.length === 0;
      status = 'ready';
    } catch {
      if (ticket === generation) status = 'blocked';
    }
  }

  onMount(() => {
    void open();
    const refresh = (event: StorageEvent) => {
      if (event.key === null || event.key === scopedKey(key)) void open();
    };
    const stop = on(window, 'storage', refresh);
    return () => {
      alive = false;
      generation++;
      stop();
    };
  });

  async function start() {
    const trip: Trip =
      mode === 'date'
        ? { mode, day: calendarDay(picked) ?? today }
        : mode === 'shuffle'
          ? { mode, previous: available[0]?.day }
          : { mode };
    if (!valid || !selected.length || !ready) return;
    const ticket = ++generation;
    const current = () => alive && ticket === generation && active() === owner;
    editing = false;
    query = '';
    chapters = [];
    status = 'loading';
    try {
      const latest = await rpc.account.ignoredUsers();
      if (!current()) return;
      ignored = latest;
    } catch {
      if (current()) status = 'blocked';
      return;
    }
    if (!selected.length) {
      reset();
      editing = true;
      return;
    }
    try {
      // Also suppress structured mentions of known contacts outside the selection.
      const excluded = [
        ...new Set([...ignored, ...rooms.flatMap((room) => room.direct_targets)]),
      ].filter((id) => id !== owner && (!choices.people.includes(id) || ignored.includes(id)));
      const result = await collect(rpc, {
        owner,
        people: selected,
        hidden: choices.hidden,
        trip,
        today,
        active: current,
        excluded,
      });
      if (!current()) return;
      chapters = result;
      status = 'done';
    } catch {
      if (current()) status = 'failed';
    }
  }

  function choose(next: Trip['mode']) {
    if (mode === next) return;
    reset();
    mode = next;
  }
</script>

<AppPageShell title={i18n.t('zobel.trip.title')} showHeader={false} maxWidth="54rem">
  <div class="trip">
    <div class="cover">
      <Dusk />
      <a class="back" data-sveltekit-replacestate href={resolve('/(app)/inbox')}
        ><ArrowLeftIcon />{i18n.t('nav.inbox')}</a
      >
      <div class="heading">
        <p><SparkleIcon weight="fill" />{shortDate.format(today)}</p>
        <h1>{i18n.t('zobel.trip.title')}</h1>
      </div>
    </div>

    {#if status === 'blocked'}
      <p role="alert">{i18n.t('zobel.trip.blocked')}</p>
      <button type="button" class="launch" onclick={open}>{i18n.t('zobel.trip.retry')}</button>
    {:else if !ready}
      <p role="status">{i18n.t('zobel.trip.loading')}</p>
    {:else}
      <div class="modes" role="group" aria-label={i18n.t('zobel.trip.mode')}>
        <button
          type="button"
          aria-pressed={mode === 'anniversary'}
          onclick={() => choose('anniversary')}
          ><ClockCounterClockwiseIcon />{i18n.t('zobel.trip.today')}</button
        >
        <button type="button" aria-pressed={mode === 'date'} onclick={() => choose('date')}
          ><CalendarDotsIcon />{i18n.t('zobel.trip.date')}</button
        >
        <button type="button" aria-pressed={mode === 'shuffle'} onclick={() => choose('shuffle')}
          ><ShuffleIcon />{i18n.t('zobel.trip.shuffle')}</button
        >
      </div>
      {#if mode === 'date'}
        <label class="picker"
          >{i18n.t('zobel.trip.pick')}
          <input
            type="date"
            min="1970-01-02"
            max={dateKey(yesterday)}
            value={picked}
            onchange={(event) => {
              picked = event.currentTarget.value;
              reset();
            }}
          />
        </label>
      {:else}
        <p class="hint">
          {i18n.t(mode === 'shuffle' ? 'zobel.trip.shuffleHint' : 'zobel.trip.todayHint')}
        </p>
      {/if}

      {#if selected.length}
        <div class="controls">
          <button
            type="button"
            class="manage"
            aria-expanded={editing}
            onclick={() => {
              reset();
              editing = !editing;
              query = '';
            }}
          >
            <UsersIcon />{i18n.t('zobel.trip.people')} <span>{selected.length}</span>
          </button>
          {#if !editing && status === 'done' && mode !== 'shuffle' && available.length}
            <button type="button" class="launch" onclick={reset}
              ><XIcon />{i18n.t('zobel.trip.close')}</button
            >
          {:else if !editing}
            <button
              type="button"
              class="launch"
              onclick={start}
              disabled={!valid || status === 'loading'}
            >
              <SparkleIcon weight="fill" />{i18n.t(
                status === 'done' && mode === 'shuffle' ? 'zobel.trip.again' : 'zobel.trip.start'
              )}
            </button>
          {/if}
        </div>
      {/if}
      {#if editing || !selected.length}
        <section class="people">
          <h2>{i18n.t('zobel.trip.choose')}</h2>
          <p>{i18n.t('zobel.trip.privacy')}</p>
          {#if selected.length}
            <div class="chips">
              {#each selected as person (person.id)}
                <button
                  type="button"
                  title={person.id}
                  aria-label={i18n.t('zobel.trip.remove', { name: person.name })}
                  onclick={() => changePerson(person.id, false)}
                  ><bdi>{person.name}</bdi><XIcon /></button
                >
              {/each}
            </div>
          {/if}
          <input
            type="search"
            autocomplete="off"
            spellcheck="false"
            aria-label={i18n.t('zobel.trip.search')}
            placeholder={i18n.t('zobel.trip.search')}
            bind:value={query}
          />
          {#if query.trim()}
            <div class="matches">
              {#each matches as person (person.id)}
                <button type="button" onclick={() => changePerson(person.id, true)}>
                  <span><bdi>{person.name}</bdi><small dir="ltr">{person.id}</small></span><span
                    aria-hidden="true">+</span
                  >
                </button>
              {:else}
                <p>{i18n.t('zobel.trip.noContact')}</p>
              {/each}
            </div>
          {/if}
          <p class="hint">{i18n.t('zobel.trip.caution')}</p>
          <div class="controls">
            {#if choices.people.length}
              <button
                type="button"
                class="plain"
                onclick={() => {
                  reset();
                  query = '';
                  save({ ...choices, people: [] });
                }}>{i18n.t('zobel.trip.clear')}</button
              >
            {/if}
            <button
              type="button"
              class="launch"
              onclick={start}
              disabled={!valid || !selected.length}
              ><SparkleIcon weight="fill" />{i18n.t('zobel.trip.start')}</button
            >
          </div>
        </section>
      {/if}
      {#if storageError}<p role="alert">{i18n.t('zobel.trip.unsaved')}</p>{/if}
      {#if selected.length && status === 'done'}
        {#if !available.length}
          <div class="empty" role="status">
            <CalendarDotsIcon size={34} />
            <h2>{i18n.t('zobel.trip.empty')}</h2>
            <p>{i18n.t('zobel.trip.emptyHint')}</p>
          </div>
        {:else}
          <div class="album">
            {#each available as chapter, index (dateKey(chapter.day))}
              <section class="chapter" class:warm={index % 2 === 1}>
                <h2>
                  <span class="star"><SparkleIcon weight="fill" /></span>
                  <time datetime={dateKey(chapter.day)}>{fullDate.format(chapter.day)}</time>
                  {#if mode === 'anniversary'}
                    <small
                      >{dateKey(chapter.day).slice(5) === dateKey(today).slice(5)
                        ? i18n.t('zobel.trip.years', {
                            count: today.getFullYear() - chapter.day.getFullYear(),
                          })
                        : i18n.t('zobel.trip.month')}</small
                    >
                  {/if}
                </h2>
                {#each chapter.moments as moment (moment.event_id)}
                  {@const name =
                    selected.find((person) => person.id === moment.person)?.name ?? moment.person}
                  <article>
                    <div class="byline">
                      <span class="initial" aria-hidden="true">{Array.from(name)[0]}</span>
                      <strong dir="auto"
                        >{moment.sender === owner
                          ? i18n.t('zobel.trip.you', { name })
                          : name}</strong
                      >
                      <time datetime={new Date(moment.origin_server_ts).toISOString()}
                        >{time.format(moment.origin_server_ts)}</time
                      >
                    </div>
                    <blockquote dir="auto">{moment.body}</blockquote>
                    <div class="actions">
                      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- roomSectionPath resolves the message route -->
                      <a href={roomSectionPath(rooms, moment.room_id, moment.event_id)}
                        >{i18n.t('zobel.trip.jump')}<ArrowUpRightIcon /></a
                      >
                      <button type="button" class="plain" onclick={() => hide(moment.event_id)}
                        ><EyeSlashIcon />{i18n.t('zobel.trip.hide')}</button
                      >
                    </div>
                  </article>
                {/each}
              </section>
            {/each}
          </div>
        {/if}
      {:else if status === 'loading'}
        <p role="status">{i18n.t('zobel.trip.loading')}</p>
      {:else if status === 'failed'}
        <p role="alert">{i18n.t('zobel.trip.failed')}</p>
      {/if}
      <footer><LockSimpleIcon />{i18n.t('zobel.trip.local')}</footer>
    {/if}
  </div>
</AppPageShell>

<style>
  /* stylelint-disable color-no-hex, function-disallowed-list -- match the illustrated sunset in both colour schemes */
  .trip {
    --ink: var(--surface-on-container);
    --muted: var(--surface-var-on-container);
    --violet: color-mix(in srgb, var(--ink) 35%, #9677f5);
    --paper: color-mix(in srgb, var(--surface-container) 94%, #a590ff);
    --line: color-mix(in srgb, var(--ink) 15%, transparent);

    color: var(--ink);
    display: flex;
    flex-direction: column;
    gap: var(--space-400);
    margin-inline: auto;
    max-width: 52rem;
    padding-bottom: max(var(--space-700), env(safe-area-inset-bottom));
  }

  h1,
  h2,
  p,
  blockquote {
    margin: 0;
  }

  h2 {
    font-size: var(--font-size-heading);
    line-height: 1.3;
  }

  .cover {
    background: #201c47;
    block-size: clamp(13rem, 29vw, 16.2rem);
    border-radius: 1.6rem;
    color: #fff9f1;
    isolation: isolate;
    overflow: hidden;
    position: relative;
  }

  button,
  a,
  .back,
  .heading p,
  .controls,
  .byline,
  .actions,
  .picker,
  .chips,
  footer,
  .chapter h2 {
    align-items: center;
    display: flex;
    gap: var(--space-200);
  }

  .trip :global(svg) {
    flex-shrink: 0;
  }

  button,
  a {
    background: none;
    border: 0;
    border-radius: 1rem;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: var(--font-size-body);
    font-weight: 550;
    justify-content: center;
    min-block-size: 2.75rem;
    padding: var(--space-200) var(--space-300);
    text-decoration: none;
  }

  :is(button, a, input):focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 3px;
  }

  button:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .cover .back {
    background: rgb(24 20 64 / 49%);
    border: 1px solid rgb(255 255 255 / 22%);
    border-radius: 2rem;
    font-size: var(--font-size-small);
    inset-block-start: 1rem;
    inset-inline-start: 1rem;
    min-block-size: 2.25rem;
    position: absolute;
  }

  .cover::before {
    background: linear-gradient(90deg, rgb(20 18 55 / 60%), transparent 72%);
    content: '';
    inset: 0;
    pointer-events: none;
    position: absolute;
    z-index: 1;
  }

  .cover .back,
  .heading {
    z-index: 2;
  }

  .heading {
    inset-inline-start: 6%;
    bottom: 16%;
    position: absolute;
    text-shadow: 0 2px 12px rgb(22 16 67 / 46%);
  }

  .heading p {
    color: #ffebbb;
    font-size: var(--font-size-label);
    font-weight: 650;
    letter-spacing: 0.06em;
  }

  h1 {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: clamp(2.3rem, 7vw, 4.6rem);
    font-weight: 500;
    letter-spacing: -0.05em;
    line-height: 1.15;
  }

  .modes {
    background: var(--paper);
    border-radius: 1.15rem;
    display: grid;
    gap: var(--space-100);
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding: var(--space-100);
  }

  .modes button {
    min-width: 0;
    padding: var(--space-200) var(--space-100);
  }

  .modes [aria-pressed='true'] {
    background: var(--surface-container);
    box-shadow: 0 2px 8px rgb(35 23 72 / 12%);
    color: var(--violet);
  }

  .hint,
  .people p,
  .empty p,
  footer {
    color: var(--muted);
    font-size: var(--font-size-label);
    line-height: 1.55;
  }

  .controls,
  .actions,
  .picker {
    flex-wrap: wrap;
    justify-content: space-between;
  }

  .picker {
    font-weight: 550;
  }

  .manage {
    border: 1px solid var(--line);
    border-radius: 2rem;
  }

  .manage span,
  .chips button,
  .initial,
  .star {
    background: color-mix(in srgb, var(--violet) 13%, transparent);
    border-radius: 2rem;
    color: var(--violet);
  }

  .manage span {
    padding: var(--space-050) var(--space-200);
  }

  .launch {
    background: linear-gradient(120deg, #7350ca, #5031ac);
    border-radius: 2rem;
    color: #fff;
    padding-inline: var(--space-500);
  }

  .people,
  .empty {
    background: var(--paper);
    border-radius: 1.5rem;
    display: grid;
    gap: var(--space-300);
    grid-template-columns: minmax(0, 1fr);
    padding: clamp(var(--space-400), 3vw, var(--space-600));
  }

  .people h2 {
    letter-spacing: -0.025em;
  }

  .chips {
    flex-wrap: wrap;
  }

  .chips button {
    max-width: 100%;
    min-block-size: 2.25rem;
  }

  bdi,
  .matches small,
  .byline strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  input {
    background: var(--surface-container);
    border: 1px solid var(--line);
    border-radius: 0.85rem;
    color: inherit;
    font: inherit;
    max-width: 100%;
    min-block-size: 2.9rem;
    min-width: 0;
    padding: var(--space-250) var(--space-400);
  }

  .matches {
    max-block-size: 15rem;
    overflow: auto;
  }

  .matches button {
    justify-content: space-between;
    text-align: start;
    width: 100%;
  }

  .matches button span:first-child {
    display: grid;
    min-width: 0;
  }

  .matches small,
  .byline time {
    color: var(--muted);
    font-size: var(--font-size-small);
  }

  .plain {
    color: var(--muted);
    font-weight: 450;
  }

  .people .launch {
    margin-inline-start: auto;
  }

  .empty {
    justify-items: center;
    text-align: center;
  }

  .album {
    display: grid;
    gap: var(--space-600);
    grid-template-columns: minmax(0, 1fr);
  }

  .chapter {
    --accent: var(--violet);

    border-inline-start: 1px solid var(--line);
    margin-inline-start: var(--space-400);
    padding-inline-start: var(--space-600);
  }

  .warm {
    --accent: color-mix(in srgb, var(--ink) 43%, #f68b60);
  }

  .chapter h2 {
    flex-wrap: wrap;
    margin-inline-start: calc(-1 * (var(--space-600) + var(--space-400)));
  }

  .chapter small {
    color: var(--muted);
    font-size: var(--font-size-small);
    font-weight: 450;
  }

  .star,
  .initial {
    align-items: center;
    background: color-mix(in srgb, var(--accent) 15%, var(--surface-container));
    color: var(--accent);
    display: flex;
    flex: none;
    font-weight: 600;
    height: 2rem;
    justify-content: center;
    width: 2rem;
  }

  article {
    background: linear-gradient(
      145deg,
      color-mix(in srgb, var(--accent) 7%, var(--surface-container)),
      var(--surface-container)
    );
    border: 1px solid var(--line);
    border-radius: 1.25rem;
    margin-top: var(--space-300);
    padding: var(--space-400) var(--space-500) var(--space-200);
  }

  .byline {
    font-size: var(--font-size-body);
  }

  .byline time {
    margin-inline-start: auto;
  }

  blockquote {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: clamp(1.2rem, 2.4vw, 1.65rem);
    line-height: 1.45;
    overflow-wrap: anywhere;
    padding: var(--space-400) var(--space-050);
    white-space: pre-line;
  }

  .actions {
    border-top: 1px solid var(--line);
  }

  .actions :is(button, a),
  .plain {
    font-size: var(--font-size-label);
    padding-inline: var(--space-050);
  }

  .actions a {
    color: var(--accent);
  }

  footer {
    align-items: flex-start;
    font-size: var(--font-size-small);
  }

  footer :global(svg) {
    margin-top: var(--space-050);
  }

  @media (any-hover: hover) {
    button:not(:disabled):hover,
    a:hover {
      box-shadow: inset 0 0 0 4rem rgb(128 110 190 / 13%);
    }

    a:hover,
    .plain:hover {
      text-decoration: underline;
    }
  }

  @media (width < 32rem) {
    .modes button {
      flex-direction: column;
      font-size: var(--font-size-small);
      gap: var(--space-100);
    }

    .controls {
      gap: var(--space-250);
    }

    .controls button {
      flex: auto;
    }

    .cover {
      border-radius: 1.2rem;
    }

    .heading {
      inset-inline-start: 5%;
      bottom: 15%;
    }

    .heading p {
      font-size: var(--font-size-small);
    }

    .chapter {
      padding-inline-start: var(--space-400);
    }

    .chapter h2 {
      font-size: var(--font-size-subheading);
      margin-inline-start: calc(-1 * (var(--space-700)));
    }

    article {
      padding: var(--space-300) var(--space-300) var(--space-150);
    }

    .actions {
      gap: var(--space-050);
    }
  }
  /* stylelint-enable color-no-hex, function-disallowed-list */
</style>
