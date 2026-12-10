<script lang="ts">
  import CalendarDotsIcon from 'phosphor-svelte/lib/CalendarDotsIcon';
  import CalendarPlusIcon from 'phosphor-svelte/lib/CalendarPlusIcon';
  import CheckIcon from 'phosphor-svelte/lib/CheckIcon';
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
  import ResponsiveDialog from '#lib/ui/primitives/ResponsiveDialog.svelte';
  import Switcher from '#lib/ui/primitives/Switcher.svelte';
  import {
    keeperFor,
    rememberScheduleChoice,
    scheduleChoice,
    type ScheduleChoice,
    type ScheduleKeeper,
    type ServerScheduling,
  } from '#lib/zobel/scheduled/choices.svelte.js';
  import {
    schedulePresets,
    type SchedulePresetId,
    type SchedulePresetTime,
  } from '#lib/zobel/scheduled/presets.js';

  import { scheduleAt, scheduleInputs, scheduledTimeLabel } from '../../composer/schedule-time.js';

  /**
   * Zobel's sheet for scheduling a message, after Beeper's: a tap on a time, or a time of one's
   * own; whether the message is dropped when someone else writes first; and whether the server
   * or this device sends it. Opened by a long press on send, in place of Sable's dialog.
   */
  interface Props {
    open?: boolean;
    empty: boolean;
    hasAttachments: boolean;
    /** What the server can do with a message scheduled in this chat. */
    server: ServerScheduling;
    /** The time of a scheduled message being edited, which it can keep. */
    dueTs?: number | null;
    onSchedule: (dueTs: number, choice: ScheduleChoice) => void;
  }

  let {
    open = $bindable(false),
    empty,
    hasAttachments,
    server,
    dueTs = null,
    onSchedule,
  }: Props = $props();

  let now = $state(Date.now());
  let presets = $derived(schedulePresets(now));
  let picking = $state(false);
  let moment = $state('');
  let chosenAt = $derived(scheduleAt(moment.slice(0, 10), moment.slice(11, 16), now));
  let cancelOnNew = $state(scheduleChoice.cancelOnNew);
  let keeperValue = $state<string>(scheduleChoice.keeper);
  let serverPossible = $derived(server !== 'none');
  let keeper = $derived(keeperFor(keeperValue as ScheduleKeeper, serverPossible));
  // The device keeps text alone, and files wait on the server only in an unencrypted chat: their
  // upload is not encrypted.
  let filesBlocked = $derived(hasAttachments && (keeper === 'device' || server !== 'open'));
  let blocked = $derived(empty || filesBlocked);

  $effect(() => {
    if (!open) return;
    now = Date.now();
    const kept = scheduleInputs(dueTs);
    picking = false;
    moment = kept.date === '' ? '' : `${kept.date}T${kept.time}`;
    cancelOnNew = scheduleChoice.cancelOnNew;
    // Files wait on the server alone: where it can, it takes them.
    keeperValue =
      hasAttachments && server === 'open'
        ? 'server'
        : keeperFor(scheduleChoice.keeper, serverPossible);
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

  function choose(dueTs: number): void {
    if (blocked) return;
    const choice: ScheduleChoice = { keeper, cancelOnNew };
    rememberScheduleChoice({ keeper: keeperValue as ScheduleKeeper, cancelOnNew });
    open = false;
    onSchedule(dueTs, choice);
  }
</script>

<ResponsiveDialog
  bind:open
  label={i18n.t('zobel.schedule.title')}
  closeLabel={i18n.t('common.close')}
>
  <div class="zobel-schedule">
    <h2>{i18n.t('zobel.schedule.title')}</h2>

    {#if empty}
      <Alert variant="warning">{i18n.t('composer.scheduleEmpty')}</Alert>
    {:else if filesBlocked}
      <Alert variant="warning">
        {i18n.t(
          server === 'open' ? 'zobel.schedule.filesNeedServer' : 'zobel.schedule.filesNotHere'
        )}
      </Alert>
    {/if}

    <ul class="times">
      {#if dueTs !== null && dueTs > now}
        <li>
          <button
            type="button"
            class="time"
            disabled={blocked}
            onclick={() => {
              choose(dueTs);
            }}
          >
            <span class="icon" aria-hidden="true"><ClockIcon /></span>
            <span class="text">
              <span class="name">{i18n.t('zobel.schedule.keepTime')}</span>
              <span class="at">{scheduledTimeLabel(dueTs, now)}</span>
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
            disabled={blocked}
            onclick={() => {
              choose(preset.at);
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
          disabled={blocked}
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
          disabled={blocked || chosenAt === null}
          onclick={() => {
            if (chosenAt !== null) choose(chosenAt);
          }}
        >
          {i18n.t('composer.scheduleConfirm')}
        </Button>
      </div>
    {/if}

    <div class="options">
      <button
        type="button"
        class="option"
        role="switch"
        aria-checked={cancelOnNew}
        onclick={() => {
          cancelOnNew = !cancelOnNew;
        }}
      >
        <span class="text">
          <span class="name">{i18n.t('zobel.schedule.cancelOnNew')}</span>
          <span class="at">{i18n.t('zobel.schedule.cancelOnNewHint')}</span>
        </span>
        <span class="check" aria-hidden="true"
          >{#if cancelOnNew}<CheckIcon />{/if}</span
        >
      </button>

      <div class="keeper">
        <Switcher
          label={i18n.t('zobel.schedule.keeper')}
          bind:value={keeperValue}
          items={[
            {
              value: 'server',
              label: i18n.t('zobel.schedule.keeperServer'),
              disabled: !serverPossible,
            },
            { value: 'device', label: i18n.t('zobel.schedule.keeperDevice') },
          ]}
        />
        {#if keeper === 'server' && server === 'unencrypted'}
          <Alert variant="warning">{i18n.t('zobel.schedule.serverUnencrypted')}</Alert>
        {:else}
          <p class="hint">
            {i18n.t(
              !serverPossible
                ? 'zobel.schedule.keeperServerMissing'
                : keeper === 'device'
                  ? 'zobel.schedule.keeperDeviceHint'
                  : server === 'encrypted'
                    ? 'zobel.schedule.serverEncrypted'
                    : 'zobel.schedule.keeperServerHint'
            )}
          </p>
        {/if}
      </div>
    </div>
  </div>
</ResponsiveDialog>

<style>
  .zobel-schedule {
    display: grid;
    gap: var(--space-300);
    padding-block-end: var(--space-200);
    width: min(26rem, 100%);
  }

  h2 {
    font-size: var(--font-size-label);
    font-weight: var(--font-weight-500);
    margin: 0;
    padding-inline: var(--space-300);
  }

  .times {
    display: grid;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .time,
  .option {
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

  .time:hover:not(:disabled),
  .option:hover {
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

  .at,
  .hint {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .pick {
    display: grid;
    gap: var(--space-300);
    padding-inline: var(--space-300);
  }

  .options {
    border-top: var(--border-width) solid var(--surface-container-line);
    display: grid;
    gap: var(--space-200);
    padding-top: var(--space-200);
  }

  .check {
    color: var(--primary-main);
    display: inline-flex;
    flex: none;
    font-size: 1.5rem;
    min-width: 1.5rem;
  }

  .keeper {
    display: grid;
    gap: var(--space-150);
    padding-inline: var(--space-300);
  }

  .hint {
    margin: 0;
  }
</style>
