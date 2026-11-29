<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import Spinner from "$lib/components/Spinner.svelte";
  import { goto } from "$app/navigation";
  import { base } from "$app/paths";
  import { page } from "$app/stores";
  import Button from "$lib/components/Button.svelte";
  import {
    startNewBook,
    linkWithCode,
    linkMessage,
    LINK_MESSAGES,
    returnPath,
    type LinkResult,
  } from "$lib/stores/link";

  let showCodeEntry = $state(false);
  let code = $state("");
  let isBusy = $state(false);
  let message = $state($linkMessage ?? "");
  linkMessage.set(null);
  // Nu vastleggen: na het koppelen stuurt de layout je al door, en dan staat
  // ?terug= niet meer in de URL.
  const next = returnPath(base, $page.url);

  async function run(action: () => Promise<LinkResult>) {
    isBusy = true;
    message = "";
    try {
      const result = await action();
      if (result === "ok") {
        await goto(next, { replaceState: true });
      } else {
        message = LINK_MESSAGES[result];
      }
    } catch (error) {
      console.error(error);
      message = LINK_MESSAGES.error;
    } finally {
      isBusy = false;
    }
  }

  function handleLink(event: SubmitEvent) {
    event.preventDefault();
    run(() => linkWithCode(code));
  }
</script>

<svelte:head>
  <title>Welkom - Mijn Recepten</title>
</svelte:head>

<div class="welcome container">
  <div class="welcome-icon" aria-hidden="true"><Icon name="pot" size={44} /></div>
  <h1>Mijn Recepten</h1>

  {#if message}
    <div class="message" role="alert"><Icon name="alert" size={22} /><span>{message}</span></div>
  {/if}

  {#if !showCodeEntry}
    <div class="choices">
      <Button
        size="lg"
        fullWidth
        disabled={isBusy}
        onclick={() => run(startNewBook)}
      >
        {#if isBusy}<Spinner /> Even geduld…{:else}Nieuw receptenboek maken{/if}
      </Button>
      <Button
        size="lg"
        variant="secondary"
        fullWidth
        disabled={isBusy}
        onclick={() => {
          showCodeEntry = true;
          message = "";
        }}
      >
        Ik heb al een code
      </Button>
    </div>
  {:else}
    <form class="choices" onsubmit={handleLink}>
      <label class="code-label" for="book-code">Jouw receptenboek-code</label>
      <input
        id="book-code"
        class="code-input"
        type="text"
        bind:value={code}
        placeholder="KOEK-4827-TAART"
        autocapitalize="characters"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        disabled={isBusy}
      />
      <Button
        size="lg"
        type="submit"
        fullWidth
        disabled={isBusy || !code.trim()}
      >
        {#if isBusy}<Spinner /> Even geduld…{:else}Koppelen{/if}
      </Button>
      <Button
        size="lg"
        variant="ghost"
        fullWidth
        disabled={isBusy}
        onclick={() => {
          showCodeEntry = false;
          message = "";
        }}
      >
        Terug
      </Button>
    </form>
  {/if}
</div>

<style>
  .welcome {
    max-width: 520px;
    padding: var(--space-2xl) var(--content-padding);
    text-align: center;
  }

  .welcome-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 96px;
    height: 96px;
    border-radius: var(--border-radius-full);
    background: var(--color-primary-soft);
    color: var(--color-primary);
  }

  h1 {
    font-size: var(--font-size-2xl);
    margin: var(--space-md) 0 var(--space-xl);
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: var(--space-lg);
  }

  .message {
    display: flex;
    align-items: flex-start;
    gap: var(--space-sm);
    background: var(--color-error-soft);
    color: var(--color-error);
    padding: var(--space-md);
    border-radius: var(--border-radius-md);
    margin-bottom: var(--space-lg);
    font-weight: var(--font-weight-medium);
    text-align: left;
  }

  .code-label {
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-semibold);
    text-align: left;
  }

  .code-input {
    width: 100%;
    min-height: var(--touch-target-large);
    padding: var(--space-md);
    font-family: inherit;
    font-size: var(--font-size-lg);
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.04em;
    text-align: center;
    text-transform: uppercase;
    color: var(--color-text);
    background: var(--color-bg-card);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--border-radius-md);
  }

  .code-input::placeholder {
    color: var(--color-text-placeholder);
    font-weight: var(--font-weight-normal);
  }

  .code-input:focus {
    outline: none;
    border-color: var(--color-border-focus);
  }
</style>
