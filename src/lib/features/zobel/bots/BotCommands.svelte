<!--
  Every command the bot's `help` lists, by its sections, each as a small form: a field for each
  parameter of its arguments line (`parseArgs`), a switch for each flag, a choice where the
  line names the options. Sending it writes the command line the bot expects; the answer
  appears in the conversation.
-->
<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon';
  import PaperPlaneRightIcon from 'phosphor-svelte/lib/PaperPlaneRightIcon';

  import { i18n } from '#lib/i18n.js';
  import Button from '#lib/ui/primitives/Button.svelte';
  import Select from '#lib/ui/primitives/Select.svelte';
  import SettingsSection from '#lib/ui/primitives/SettingsSection.svelte';
  import Switch from '#lib/ui/primitives/Switch.svelte';
  import TextInput from '#lib/ui/primitives/TextInput.svelte';
  import type { BotConversation } from '#lib/zobel/bots/conversation.svelte.js';
  import {
    buildCommand,
    formComplete,
    type ArgValue,
    type HelpCommand,
  } from '#lib/zobel/bots/replies.js';

  interface Props {
    conversation: BotConversation;
  }

  let { conversation }: Props = $props();

  /** The values of each command's form, by command name. */
  const values = $state<Record<string, ArgValue[]>>({});
  let open = $state<string | null>(null);
  let sending = $state<string | null>(null);

  function valuesOf(command: HelpCommand): ArgValue[] {
    return values[command.name] ?? [];
  }

  function toggle(command: HelpCommand, expanded: boolean): void {
    values[command.name] ??= command.params.map(() => undefined);
    open = expanded ? null : command.name;
  }

  async function send(command: HelpCommand): Promise<void> {
    sending = command.name;
    try {
      await conversation.run(buildCommand(command.name, command.params, valuesOf(command)));
      values[command.name] = command.params.map(() => undefined);
    } finally {
      sending = null;
    }
  }
</script>

{#if conversation.help}
  <SettingsSection
    title={i18n.t('zobel.bots.commands')}
    description={i18n.t('zobel.bots.commandsHint')}
    headingId="zobel-bot-commands"
  >
    <div class="command-sections">
      {#each conversation.help.sections as section (section.name)}
        <div class="command-section">
          {#if section.name}<h3 class="command-section-name">{section.name}</h3>{/if}
          <ul class="commands">
            {#each section.commands as command (command.name)}
              {@const expanded = open === command.name}
              <li class="command">
                <button
                  type="button"
                  class="command-head"
                  aria-expanded={expanded}
                  onclick={() => toggle(command, expanded)}
                >
                  <span class="command-text">
                    <code class="command-name">{command.name}</code>
                    <span class="command-description">{command.description}</span>
                  </span>
                  <CaretDownIcon class={['command-caret', { open: expanded }]} aria-hidden="true" />
                </button>
                {#if expanded}
                  {@const form = valuesOf(command)}
                  <form
                    class="command-form"
                    onsubmit={(event) => {
                      event.preventDefault();
                      void send(command);
                    }}
                  >
                    {#each command.params as param, index (index)}
                      <label class="command-field">
                        {#if param.kind === 'flag'}
                          <span class="field-label"><code>{param.flag}</code></span>
                          <Switch
                            label={param.flag}
                            checked={form[index] === true}
                            onCheckedChange={(checked) => (form[index] = checked)}
                          />
                        {:else if param.kind === 'choice'}
                          <span class="field-label">
                            {param.required
                              ? i18n.t('zobel.bots.choose')
                              : i18n.t('zobel.bots.chooseOptional')}
                          </span>
                          <Select
                            value={typeof form[index] === 'string' ? form[index] : ''}
                            aria-label={param.label}
                            items={[
                              ...(param.required
                                ? []
                                : [{ value: '', label: i18n.t('zobel.bots.nothingChosen') }]),
                              ...param.options.map((option) => ({ value: option, label: option })),
                            ]}
                            onValueChange={(value) => (form[index] = value)}
                          />
                        {:else}
                          <span class="field-label">
                            {param.kind === 'option' ? `${param.flag} ` : ''}{param.label}
                            {#if !param.required}
                              <span class="optional">{i18n.t('zobel.bots.optional')}</span>
                            {/if}
                          </span>
                          <TextInput
                            value={typeof form[index] === 'string' ? form[index] : ''}
                            oninput={(event) => (form[index] = event.currentTarget.value)}
                            placeholder={param.label}
                            autocomplete="off"
                            spellcheck={false}
                          />
                        {/if}
                      </label>
                    {/each}
                    <div class="command-actions">
                      <code class="command-preview"
                        >{conversation.prefix ? `${conversation.prefix} ` : ''}{buildCommand(
                          command.name,
                          command.params,
                          form
                        )}</code
                      >
                      <Button
                        type="submit"
                        variant="primary"
                        size="small"
                        disabled={!formComplete(command.params, form) || sending !== null}
                        loading={sending === command.name}
                      >
                        <PaperPlaneRightIcon aria-hidden="true" />
                        {i18n.t('zobel.bots.run')}
                      </Button>
                    </div>
                  </form>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/each}
    </div>
  </SettingsSection>
{/if}

<style>
  .command-sections {
    display: flex;
    flex-direction: column;
    gap: var(--space-300);
  }

  .command-section-name {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    font-weight: 600;
    margin: 0 0 var(--space-100);
    text-transform: uppercase;
  }

  .commands {
    display: flex;
    flex-direction: column;
    gap: var(--space-050);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .command {
    background: var(--surface-container);
    border-radius: var(--radius);
  }

  .command-head {
    align-items: center;
    background: none;
    border: 0;
    color: inherit;
    cursor: pointer;
    display: flex;
    font: inherit;
    gap: var(--space-200);
    padding: var(--space-200) var(--space-300);
    text-align: start;
    width: 100%;
  }

  .command-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .command-description,
  .field-label,
  .optional {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
  }

  .command-head :global(.command-caret) {
    flex: none;
  }

  @media (prefers-reduced-motion: no-preference) {
    .command-head :global(.command-caret) {
      transition: rotate 150ms ease;
    }
  }

  .command-head :global(.command-caret.open) {
    rotate: 180deg;
  }

  .command-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-200);
    padding: 0 var(--space-300) var(--space-300);
  }

  .command-field {
    display: flex;
    flex-direction: column;
    gap: var(--space-100);
  }

  .optional {
    margin-inline-start: var(--space-100);
    opacity: 0.8;
  }

  .command-actions {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-200);
    justify-content: space-between;
  }

  .command-preview {
    color: var(--surface-var-on-container);
    font-size: var(--font-size-small);
    overflow-wrap: anywhere;
  }
</style>
