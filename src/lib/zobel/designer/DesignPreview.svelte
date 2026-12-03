<!--
  A small picture of the app in the design editor: a list of chats, a chat with bubbles, the
  message field and the controls, drawn with the same variables as the app itself. The design
  is shown on the whole app while it is edited (Sable's theme preview), so this follows it.
-->
<script lang="ts">
  import { i18n } from '#lib/i18n.js';

  const t = (key: string): string => i18n.t(`zobel.designer.preview.${key}`);
</script>

<div class="design-preview" aria-hidden="true">
  <div class="dp-list">
    <div class="dp-bar"><span class="dp-title">{t('chats')}</span></div>
    {#each [['A', 'anna', 'annaText', 2], ['P', 'paul', 'paulText', 0], ['N', 'news', 'newsText', 0]] as const as [letter, name, text, unread] (name)}
      <div class={['dp-row', { 'dp-current': name === 'anna' }]}>
        <span class="dp-avatar">{letter}</span>
        <span class="dp-lines">
          <span class="dp-name">{t(name)}</span>
          <span class="dp-text">{t(text)}</span>
        </span>
        <span class="dp-side">
          <span class="dp-time">12:0{unread}</span>
          {#if unread > 0}<span class="dp-badge">{unread}</span>{/if}
        </span>
      </div>
    {/each}
  </div>
  <div class="dp-chat">
    <div class="dp-bar">
      <span class="dp-avatar dp-small">A</span><span class="dp-title">{t('anna')}</span>
    </div>
    <div class="dp-messages">
      <span class="dp-bubble dp-other">{t('hello')}</span>
      <span class="dp-bubble dp-own">{t('answer')}</span>
      <span class="dp-bubble dp-other">{t('question')}</span>
    </div>
    <div class="dp-composer"><span>{t('composer')}</span><span class="dp-send">➤</span></div>
  </div>
  <div class="dp-controls">
    <span class="dp-button dp-primary">{t('primary')}</span>
    <span class="dp-button dp-secondary">{t('secondary')}</span>
    <span class="dp-switch"><span></span></span>
    <span class="dp-chip dp-success">{t('success')}</span>
    <span class="dp-chip dp-warn">{t('warn')}</span>
    <span class="dp-chip dp-crit">{t('crit')}</span>
  </div>
</div>

<style>
  .design-preview {
    background: var(--bg-container);
    border: var(--border-width) solid var(--bg-container-line);
    border-radius: var(--radius-outer);
    box-shadow: 0 2px 12px var(--shadow-color);
    color: var(--bg-on-container);
    display: grid;
    font-family: var(--font-family);
    font-size: 0.75rem;
    gap: 0;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    line-height: var(--line-height-body);
    overflow: hidden;
    user-select: none;
  }

  .dp-bar {
    align-items: center;
    background: var(--surface-container);
    border-block-end: var(--border-width) solid var(--surface-container-line);
    color: var(--surface-on-container);
    display: flex;
    gap: 0.375rem;
    min-height: 2rem;
    padding: 0 0.5rem;
  }

  .dp-title {
    font-weight: var(--font-weight-bold);
    line-height: var(--line-height-heading);
  }

  .dp-list {
    border-inline-end: var(--border-width) solid var(--bg-container-line);
    min-width: 0;
  }

  .dp-row {
    align-items: center;
    border-radius: var(--radius);
    display: flex;
    gap: 0.375rem;
    margin: 0.25rem;
    padding: 0.25rem;
  }

  .dp-row.dp-current {
    background: var(--bg-container-active);
  }

  .dp-avatar {
    align-items: center;
    background: var(--primary-container);
    border-radius: 50%;
    color: var(--primary-on-container);
    display: inline-flex;
    flex: none;
    font-weight: var(--font-weight-medium);
    height: 1.75rem;
    justify-content: center;
    width: 1.75rem;
  }

  .dp-avatar.dp-small {
    height: 1.25rem;
    width: 1.25rem;
  }

  .dp-lines {
    display: grid;
    min-width: 0;
  }

  .dp-name {
    font-weight: var(--font-weight-medium);
  }

  .dp-name,
  .dp-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dp-text,
  .dp-time {
    color: var(--sec-main);
    font-size: 0.6875rem;
  }

  .dp-side {
    align-items: flex-end;
    display: grid;
    gap: 0.125rem;
    justify-items: end;
    margin-inline-start: auto;
  }

  .dp-badge {
    background: var(--primary-main);
    border-radius: var(--radius-pill, 9999px);
    color: var(--primary-on-main);
    font-size: 0.625rem;
    font-weight: var(--font-weight-bold);
    min-width: 1rem;
    padding: 0 0.25rem;
    text-align: center;
  }

  .dp-chat {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .dp-messages {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.5rem;
  }

  .dp-bubble {
    border-radius: var(--zobel-bubble-radius, var(--radius));
    max-width: 85%;
    padding: 0.25rem 0.5rem;
  }

  .dp-bubble.dp-other {
    align-self: flex-start;
    background: var(--zobel-bubble-other, var(--bg-container-active));
    color: var(--zobel-bubble-other-text, var(--bg-on-container));
  }

  .dp-bubble.dp-own {
    align-self: flex-end;
    background: var(--zobel-bubble-own, var(--primary-main));
    color: var(--zobel-bubble-own-text, var(--primary-on-main));
  }

  /* Sable's look draws the bubbles in other shades than the messenger look. */
  :global(html:not([data-zobel-look='messenger'])) .dp-bubble.dp-other {
    background: var(--zobel-bubble-other, var(--surface-var-container));
    color: var(--zobel-bubble-other-text, var(--surface-var-on-container));
  }

  :global(html:not([data-zobel-look='messenger'])) .dp-bubble.dp-own {
    background: var(--zobel-bubble-own, var(--primary-container));
    color: var(--zobel-bubble-own-text, var(--primary-on-container));
  }

  .dp-composer {
    align-items: center;
    background: var(--surface-container);
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: calc(var(--zobel-bubble-radius, var(--radius)) + 0.25rem);
    color: var(--sec-main);
    display: flex;
    justify-content: space-between;
    margin: 0 0.5rem 0.5rem;
    padding: 0.25rem 0.5rem;
  }

  .dp-send {
    color: var(--primary-main);
  }

  .dp-controls {
    align-items: center;
    background: var(--surface-var-container);
    border-block-start: var(--border-width) solid var(--bg-container-line);
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    grid-column: 1 / -1;
    padding: 0.5rem;
  }

  .dp-button {
    border-radius: var(--radius);
    font-weight: var(--font-weight-medium);
    padding: 0.25rem 0.625rem;
  }

  .dp-primary {
    background: var(--primary-main);
    color: var(--primary-on-main);
  }

  .dp-secondary {
    background: var(--sec-container);
    color: var(--sec-on-container);
  }

  .dp-switch {
    background: var(--primary-main);
    border-radius: 9999px;
    display: inline-flex;
    height: 1rem;
    justify-content: flex-end;
    padding: 0.125rem;
    width: 1.75rem;
  }

  .dp-switch > span {
    background: var(--primary-on-main);
    border-radius: 50%;
    width: 0.75rem;
  }

  .dp-chip {
    border: var(--border-width) solid transparent;
    border-radius: var(--radius-pill, 9999px);
    font-size: 0.6875rem;
    padding: 0 0.5rem;
  }

  .dp-success {
    background: var(--success-container);
    border-color: var(--success-container-line);
    color: var(--success-on-container);
  }

  .dp-warn {
    background: var(--warn-container);
    border-color: var(--warn-container-line);
    color: var(--warn-on-container);
  }

  .dp-crit {
    background: var(--crit-container);
    border-color: var(--crit-container-line);
    color: var(--crit-on-container);
  }
</style>
