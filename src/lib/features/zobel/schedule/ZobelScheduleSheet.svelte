<script lang="ts">
  import CheckIcon from 'phosphor-svelte/lib/CheckIcon';

  import { i18n } from '#lib/i18n.js';
  import Alert from '#lib/ui/primitives/Alert.svelte';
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
  import { scheduleInputs } from '../../composer/schedule-time.js';
  import TimeChoices from './TimeChoices.svelte';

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
  let moment = $state('');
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
    moment = kept.date === '' ? '' : `${kept.date}T${kept.time}`;
    cancelOnNew = scheduleChoice.cancelOnNew;
    // Files wait on the server alone: where it can, it takes them.
    keeperValue =
      hasAttachments && server === 'open'
        ? 'server'
        : keeperFor(scheduleChoice.keeper, serverPossible);
  });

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

    <TimeChoices
      {now}
      bind:moment
      disabled={blocked}
      first={dueTs !== null && dueTs > now
        ? { label: i18n.t('zobel.schedule.keepTime'), at: dueTs }
        : null}
      confirm={i18n.t('composer.scheduleConfirm')}
      onChoose={choose}
    />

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
        <span class="check" aria-hidden="true">
          {#if cancelOnNew}<CheckIcon />{/if}
        </span>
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

  .option:hover {
    background: var(--surface-container-hover);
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
