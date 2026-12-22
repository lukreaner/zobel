<!--
  Times to choose at a tap ("This evening", "Tomorrow" …) and one of one's own, for scheduling a
  message and for being reminded of one.
-->
<script lang="ts">
  import CalendarDotsIcon from 'phosphor-svelte/lib/CalendarDotsIcon';
  import CalendarPlusIcon from 'phosphor-svelte/lib/CalendarPlusIcon';
  import ClockIcon from 'phosphor-svelte/lib/ClockIcon';
  import CouchIcon from 'phosphor-svelte/lib/CouchIcon';
  import MoonIcon from 'phosphor-svelte/lib/MoonIcon';
  import SunIcon from 'phosphor-svelte/lib/SunIcon';
  import type { Component } from 'svelte';

  import { currentLocale, i18n } from '#lib/i18n.js';
  import { formatTime } from '#lib/ui/date-time.js';
  import Alert from '#lib/ui/primitives/Alert.svelte';
  import Button from '#lib/ui/primitives/Button.svelte';
  import DateTimeField from '#lib/ui/primitives/DateTimeField.svelte';
  import {
    schedulePresets,
    type SchedulePresetId,
    type SchedulePresetTime,
  } from '#lib/zobel/scheduled/presets.js';

  import { scheduleAt, scheduledTimeLabel } from '../../composer/schedule-time.js';

  interface Props {
    now: number;
    /** The time of one's own, as the field has it. */
    moment?: string;
    disabled?: boolean;
    /** Offered above the others: the time a message is scheduled for, or one it names. */
    first?: { label: string; at: number } | null;
    /** What the button for a time of one's own says. */
    confirm: string;
    onChoose: (at: number) => void;
  }

  let {
    now,
    moment = $bindable(''),
    disabled = false,
    first = null,
    confirm,
    onChoose,
  }: Props = $props();

  let presets = $derived(schedulePresets(now));
  let picking = $state(false);
  let chosenAt = $derived(scheduleAt(moment.slice(0, 10), moment.slice(11, 16), now));

  $effect(() => {
    void now;
    picking = false;
  });

  const ICONS: Partial<Record<SchedulePresetId, Component>> = {
    evening: MoonIcon,
    tomorrow: SunIcon,
    weekend: CouchIcon,
    nextWeek: CalendarDotsIcon,
  };
  const GLYPHS: Partial<Record<SchedulePresetId, string>> = { hour: '+1', twoHours: '+2' };

  function when(preset: SchedulePresetTime): string {
    const time = formatTime(preset.at);
    if (preset.id !== 'weekend' && preset.id !== 'nextWeek') return time;
    const day = new Date(preset.at).toLocaleDateString(currentLocale(), { weekday: 'short' });
    return `${day}, ${time}`;
  }
</script>

<ul class="times">
  {#if first}
    <li>
      <button
        type="button"
        class="time"
        {disabled}
        onclick={() => {
          onChoose(first.at);
        }}
      >
        <span class="icon" aria-hidden="true"><ClockIcon /></span>
        <span class="text">
          <span class="name">{first.label}</span>
          <span class="at">{scheduledTimeLabel(first.at, now)}</span>
        </span>
      </button>
    </li>
  {/if}
  {#each presets as preset (preset.id)}
    {@const Icon = ICONS[preset.id]}
    <li>
      <button
        type="button"
        class="time"
        {disabled}
        onclick={() => {
          onChoose(preset.at);
        }}
      >
        <span class="icon" aria-hidden="true">
          {#if Icon}<Icon />{:else}<span class="glyph">{GLYPHS[preset.id]}</span>{/if}
        </span>
        <span class="text">
          <span class="name">{i18n.t(`zobel.schedule.${preset.id}`)}</span>
          <span class="at">{when(preset)}</span>
        </span>
      </button>
    </li>
  {/each}
  <li>
    <button
      type="button"
      class="time"
      {disabled}
      aria-expanded={picking}
      onclick={() => {
        picking = !picking;
      }}
    >
      <span class="icon" aria-hidden="true"><CalendarPlusIcon /></span>
      <span class="text"><span class="name">{i18n.t('zobel.schedule.pick')}</span></span>
    </button>
  </li>
</ul>

{#if picking}
  <div class="pick">
    <DateTimeField label={i18n.t('common.dateAndTime')} bind:value={moment} />
    {#if moment !== '' && chosenAt === null}
      <Alert variant="critical" role="alert">{i18n.t('composer.schedulePast')}</Alert>
    {/if}
    <Button
      type="button"
      disabled={disabled || chosenAt === null}
      onclick={() => {
        if (chosenAt !== null) onChoose(chosenAt);
      }}
    >
      {confirm}
    </Button>
  </div>
{/if}

<style>
  .times {
    display: grid;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .time {
    align-items: center;
    background: none;
    border: 0;
    border-radius: var(--radius);
    color: inherit;
    cursor: pointer;
    display: flex;
    font: inherit;
    gap: var(--space-400);
    min-height: var(--target-hit);
    padding: var(--space-200) var(--space-300);
    text-align: start;
    width: 100%;
  }

  .time:hover:not(:disabled) {
    background: var(--surface-container-hover);
  }

  .time:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .icon {
    align-items: center;
    display: inline-flex;
    flex: none;
    font-size: 1.5rem;
    justify-content: center;
    width: 2rem;
  }

  .glyph {
    font-size: var(--font-size-heading);
    font-weight: var(--font-weight-600);
  }

  .text {
    display: grid;
    flex: 1;
    gap: var(--space-050);
    min-width: 0;
  }

  .name {
    font-size: var(--font-size-body);
  }

  .at {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .pick {
    display: grid;
    gap: var(--space-300);
    padding-inline: var(--space-300);
  }
</style>
