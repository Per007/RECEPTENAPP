<script lang="ts">
  // "Zoek foto online": zoekt foto's van het gerecht op de bronnenlijst en laat er één kiezen.
  import type { PhotoCandidate } from "$lib/api/types";
  import { aiPhoto, aiPhotos, ApiError, OfflineError } from "$lib/api/client";
  import { saveErrorMessage } from "$lib/stores/recipes";
  import { settings } from "$lib/stores/settings";
  import { resizeImage } from "$lib/utils/image";
  import Icon from "./Icon.svelte";

  interface Props {
    /** De naam van het gerecht. */
    title: string;
    /** De bronpagina van het recept: daar kijken we eerst. */
    sourceUrl?: string;
    /** Krijgt de gekozen foto als JPEG-data-URL; mag een belofte teruggeven (bijv. opslaan). */
    onPick: (imageData: string) => void | Promise<void>;
  }

  let { title, sourceUrl, onPick }: Props = $props();

  let isOpen = $state(false);
  let isSearching = $state(false);
  let photos = $state<PhotoCandidate[] | null>(null);
  let pickingUrl = $state<string | null>(null);
  let failedImages = $state<Record<string, true>>({});
  let errorMessage = $state("");
  let doneMessage = $state("");

  const visible = $derived((photos ?? []).filter((p) => !failedImages[p.imageUrl]));

  function message(error: unknown): string {
    if (error instanceof OfflineError) {
      return "Geen verbinding met de server. Controleer de internetverbinding en probeer het opnieuw.";
    }
    if (error instanceof ApiError) {
      switch (error.code) {
        case "ai_unavailable":
          return "Foto's zoeken is op de server nog niet ingesteld. Vraag de beheerder om de GreenPT-sleutel in te stellen.";
        case "rate_limited":
          return "Er is net veel gezocht. Wacht een minuutje en probeer het opnieuw.";
        case "photo_unavailable":
          return "Deze foto kon niet worden opgehaald. Kies een andere.";
        case "invalid_request":
          return "Geef het recept eerst een naam.";
      }
    }
    return "Het is niet gelukt. Probeer het later opnieuw.";
  }

  async function search() {
    isOpen = true;
    isSearching = true;
    errorMessage = "";
    doneMessage = "";
    photos = null;
    failedImages = {};
    try {
      photos = await aiPhotos({
        title: title.trim(),
        sources: $settings.aiSources,
        sourceUrl: sourceUrl?.trim() || undefined,
      });
    } catch (error) {
      errorMessage = message(error);
    } finally {
      isSearching = false;
    }
  }

  async function pick(photo: PhotoCandidate) {
    pickingUrl = photo.imageUrl;
    errorMessage = "";
    try {
      let imageData: string;
      try {
        imageData = await resizeImage(await aiPhoto(photo));
      } catch (error) {
        errorMessage = message(error);
        return;
      }
      try {
        await onPick(imageData);
      } catch (error) {
        errorMessage = saveErrorMessage(error);
        return;
      }
      isOpen = false;
      photos = null;
      doneMessage = `Foto van ${photo.source} toegevoegd.`;
    } finally {
      pickingUrl = null;
    }
  }

  function close() {
    isOpen = false;
    photos = null;
    errorMessage = "";
  }
</script>

<div class="photo-search">
  {#if !isOpen}
    <button type="button" class="btn btn-secondary search-btn" onclick={search} disabled={!title.trim()}>
      <Icon name="sparkles" size={22} />
      Zoek foto online
    </button>
    {#if doneMessage}
      <p class="done" role="status">
        <Icon name="check" size={20} />
        {doneMessage}
      </p>
    {/if}
  {:else}
    <div class="panel" role="region" aria-label="Gevonden foto's">
      <div class="panel-head">
        <h3>Kies een foto</h3>
        <button type="button" class="close" onclick={close} aria-label="Sluiten">
          <Icon name="x" size={22} />
        </button>
      </div>

      {#if isSearching}
        <p class="status" role="status">Foto's zoeken op je receptsites…</p>
      {:else if errorMessage && photos === null}
        <p class="error" role="alert">{errorMessage}</p>
        <button type="button" class="btn btn-secondary" onclick={search}>Opnieuw proberen</button>
      {:else if photos && visible.length === 0}
        <p class="status">Geen foto's gevonden voor "{title}". Probeer een kortere of andere naam.</p>
      {:else if photos}
        <p class="hint">
          Tik op een foto om hem aan het recept toe te voegen. De foto's komen van de genoemde sites; gebruik
          ze alleen voor je eigen receptenboek.
        </p>
        {#if errorMessage}
          <p class="error" role="alert">{errorMessage}</p>
        {/if}
        <ul class="grid" role="list">
          {#each visible as photo (photo.imageUrl)}
            <li>
              <button
                type="button"
                class="candidate"
                onclick={() => pick(photo)}
                disabled={pickingUrl !== null}
                aria-label="Foto van {photo.source} kiezen"
              >
                <img
                  src={photo.imageUrl}
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  onerror={() => (failedImages = { ...failedImages, [photo.imageUrl]: true })}
                />
                <span class="source">
                  {pickingUrl === photo.imageUrl ? "Toevoegen…" : photo.source}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}
</div>

<style>
  .photo-search {
    margin-top: var(--space-sm);
  }

  .search-btn {
    color: var(--color-ai);
    border-color: var(--color-ai);
  }

  .done {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    margin-top: var(--space-xs);
    color: var(--color-text-secondary);
  }

  .panel {
    padding: var(--space-md);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--border-radius-lg, 12px);
    background: var(--color-ai-soft);
  }

  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-sm);
    margin-bottom: var(--space-sm);
  }

  .panel-head h3 {
    margin: 0;
  }

  .close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: var(--touch-target-min);
    min-height: var(--touch-target-min);
    border: none;
    background: none;
    color: var(--color-text);
    cursor: pointer;
  }

  .hint,
  .status {
    color: var(--color-text-secondary);
    margin-bottom: var(--space-sm);
  }

  .error {
    color: var(--color-error, #b00020);
    margin-bottom: var(--space-sm);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: var(--space-sm);
    list-style: none;
    padding: 0;
    margin: 0;
  }

  .candidate {
    display: flex;
    flex-direction: column;
    width: 100%;
    padding: 0;
    overflow: hidden;
    border: var(--border-width) solid var(--color-border-strong);
    border-radius: var(--border-radius-md, 8px);
    background: var(--color-bg-card);
    color: var(--color-text);
    cursor: pointer;
  }

  .candidate:hover:not(:disabled) {
    border-color: var(--color-ai);
  }

  .candidate:disabled {
    cursor: wait;
    opacity: 0.7;
  }

  .candidate img {
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    background: var(--color-bg-subtle);
  }

  .source {
    padding: var(--space-xs);
    font-size: var(--font-size-sm);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
