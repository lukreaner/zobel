<!--
  A small drawing of the list of chats in one of the two looks, for the welcome: the messenger
  look with round pictures, the last message and its menu of lists at the top, floating at the
  bottom or as a bar of round spaces at the left, Sable's look with its bar of spaces and plain rows.
-->
<script lang="ts">
  interface Props {
    look: 'messenger' | 'sable';
    menu: 'top' | 'bottom' | 'rail';
  }

  let { look, menu }: Props = $props();
  const ROWS = [0, 1, 2, 3];
</script>

<span class={['sketch', look, `menu-${menu}`]} aria-hidden="true">
  {#if look === 'sable' || menu === 'rail'}
    <span class="spaces">
      {#each ROWS as row (row)}<span class="space"></span>{/each}
    </span>
  {/if}
  <span class="list">
    {#if look === 'messenger' && menu === 'top'}
      <span class="tabs"><span></span><span></span><span></span></span>
    {:else if look === 'sable'}
      <span class="title"></span>
    {/if}
    {#each ROWS as row (row)}
      <span class="row">
        <span class="avatar"></span>
        <span class="lines">
          <span class="line name"></span>
          {#if look === 'messenger'}<span class="line message"></span>{/if}
        </span>
      </span>
    {/each}
    {#if look === 'messenger' && menu === 'bottom'}
      <span class="pill"><span></span><span></span><span></span></span>
    {/if}
  </span>
</span>

<style>
  .sketch {
    aspect-ratio: 4 / 5;
    background: var(--bg-container);
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radius-inner);
    display: flex;
    overflow: hidden;
    position: relative;
  }

  .spaces {
    align-items: center;
    background: var(--surface-container);
    display: flex;
    flex: 0 0 22%;
    flex-direction: column;
    gap: 8%;
    padding-top: 12%;
  }

  .space {
    aspect-ratio: 1;
    background: var(--surface-container-line);
    border-radius: 30%;
    width: 60%;
  }

  .messenger .space {
    border-radius: 50%;
  }

  .list {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6%;
    min-width: 0;
    padding: 10% 8%;
    position: relative;
  }

  .tabs,
  .pill {
    display: flex;
    gap: 6%;
  }

  .tabs span,
  .pill span {
    background: var(--surface-container-line);
    border-radius: var(--radii-pill);
    flex: 1;
    height: 0.4rem;
  }

  .tabs span:first-child,
  .pill span:first-child {
    background: var(--primary-main);
  }

  .pill {
    background: var(--surface-container);
    border: var(--border-width) solid var(--surface-container-line);
    border-radius: var(--radii-pill);
    inset-inline: 14%;
    bottom: 6%;
    padding: 5% 7%;
    position: absolute;
  }

  .title {
    background: var(--surface-container-line);
    border-radius: var(--radii-pill);
    height: 0.45rem;
    width: 55%;
  }

  .row {
    align-items: center;
    display: flex;
    gap: 8%;
  }

  .avatar {
    aspect-ratio: 1;
    background: color-mix(in srgb, var(--primary-main) 55%, var(--surface-container-line));
    border-radius: 30%;
    flex: 0 0 18%;
  }

  .messenger .avatar {
    border-radius: 50%;
    flex-basis: 22%;
  }

  .lines {
    display: grid;
    flex: 1;
    gap: var(--space-100);
  }

  .line {
    background: var(--surface-container-line);
    border-radius: var(--radii-pill);
    height: 0.35rem;
  }

  .name {
    width: 70%;
  }

  .messenger .name {
    background: var(--surface-var-on-container);
    opacity: 0.5;
  }

  .message {
    width: 90%;
  }
</style>
