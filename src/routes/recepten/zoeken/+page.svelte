<script lang="ts">
  import { goto } from "$app/navigation";
  import { base } from "$app/paths";
  import { CATEGORIES, getCategoryLabel } from "$lib/db/types";
  import type { AiCriteria, AiSearchResult, PhotoCandidate, RecipeDraft } from "$lib/api/types";
  import { aiSearch as lastSearch, rememberImport } from "$lib/stores/aiSearch";
  import { aiPhoto, aiRecipe, aiSearch, ApiError, OfflineError } from "$lib/api/client";
  import { resizeImage } from "$lib/utils/image";
  import { addRecipe, saveErrorMessage } from "$lib/stores/recipes";
  import { settings } from "$lib/stores/settings";
  import Button from "$lib/components/Button.svelte";
  import Icon from "$lib/components/Icon.svelte";

  // Voorwaarden, resultaten en wat al geïmporteerd is staan in $lastSearch, zodat ze er na
  // het importeren (en terug navigeren) nog zijn.
  let isSearching = $state(false);
  let openUrl = $state<string | null>(null);
  let loadingUrl = $state<string | null>(null);
  let draft = $state<RecipeDraft | null>(null);
  let draftMethod = $state<"structured" | "ai">("structured");
  /** De foto van het gerecht op de receptpagina, en of die mee moet bij importeren. */
  let draftPhoto = $state<PhotoCandidate | null>(null);
  let withPhoto = $state(true);
  let isImporting = $state(false);
  let errorMessage = $state("");

  function criteria(): AiCriteria {
    const c: AiCriteria = {};
    const { ingredients, category, maxCookTime, servings, wishes } = $lastSearch;
    if (ingredients.trim()) c.ingredients = ingredients.trim();
    if (category) c.category = category;
    if (maxCookTime && maxCookTime > 0) c.maxCookTime = Math.round(maxCookTime);
    if (servings && servings > 0) c.servings = Math.round(servings);
    if (wishes.trim()) c.wishes = wishes.trim();
    return c;
  }

  /** Foutmelding in gewone taal. */
  function aiErrorMessage(error: unknown): string {
    if (error instanceof OfflineError) {
      return "Geen verbinding met de server. Controleer de internetverbinding en probeer het opnieuw.";
    }
    if (error instanceof ApiError) {
      switch (error.code) {
        case "ai_unavailable":
          return "AI-zoeken is op de server nog niet ingesteld. Vraag de beheerder om de GreenPT-sleutel in te stellen.";
        case "rate_limited":
          return "Er is net veel gezocht. Wacht een minuutje en probeer het opnieuw.";
        case "no_recipe_found":
          return "Op deze pagina staat geen los recept (het is bijvoorbeeld een overzicht van meerdere recepten). Probeer een ander resultaat.";
        case "page_unavailable":
          return "Deze site laat de app de pagina niet ophalen. Open het recept via de site zelf, of kies een ander resultaat.";
        case "source_not_allowed":
          return "Deze site staat niet (meer) op je bronnenlijst.";
        case "invalid_request":
          return "Vul minstens één voorwaarde in.";
        case "unknown_code":
          return "Dit apparaat is niet (meer) gekoppeld aan een receptenboek.";
      }
    }
    return "Het zoeken is niet gelukt. Probeer het later opnieuw.";
  }

  async function search(event: SubmitEvent) {
    event.preventDefault();
    const c = criteria();
    if (Object.keys(c).length === 0) {
      errorMessage = "Vul minstens één voorwaarde in, bijvoorbeeld een ingrediënt.";
      return;
    }
    isSearching = true;
    errorMessage = "";
    lastSearch.update((s) => ({ ...s, results: null }));
    openUrl = null;
    draft = null;
    try {
      const results = await aiSearch(c, $settings.aiSources);
      lastSearch.update((s) => ({ ...s, results }));
    } catch (error) {
      errorMessage = aiErrorMessage(error);
    } finally {
      isSearching = false;
    }
  }

  async function view(result: AiSearchResult) {
    if (openUrl === result.url) {
      openUrl = null;
      draft = null;
      return;
    }
    loadingUrl = result.url;
    errorMessage = "";
    try {
      const response = await aiRecipe({
        url: result.url,
        sources: $settings.aiSources,
        content: result.content,
        category: $lastSearch.category || undefined,
      });
      draft = response.recipe;
      draftMethod = response.method;
      draftPhoto = response.photo ?? null;
      withPhoto = true;
      openUrl = result.url;
    } catch (error) {
      errorMessage = aiErrorMessage(error);
    } finally {
      loadingUrl = null;
    }
  }

  async function importDraft() {
    if (!draft || !openUrl) return;
    const url = openUrl;
    isImporting = true;
    errorMessage = "";
    try {
      // De foto is een extraatje: lukt het ophalen niet, dan importeren we zonder.
      const photos: string[] = [];
      if (draftPhoto && withPhoto) {
        try {
          photos.push(await resizeImage(await aiPhoto(draftPhoto)));
        } catch (error) {
          console.warn("Foto ophalen mislukt", error);
        }
      }
      const recipe = await addRecipe({
        title: draft.title,
        category: draft.category,
        ingredients: draft.ingredients,
        instructions: draft.instructions || undefined,
        servings: draft.servings,
        cookTime: draft.cookTime,
        sourceUrl: draft.sourceUrl,
        photos,
        isFavorite: false,
        origin: "ai",
      });
      rememberImport(url, recipe.id);
      // "van=zoeken": de receptpagina toont dan een link terug naar deze resultaten.
      goto(`${base}/recepten/${recipe.id}?van=zoeken`);
    } catch (error) {
      errorMessage = saveErrorMessage(error);
    } finally {
      isImporting = false;
    }
  }
</script>

<svelte:head>
  <title>Zoek met AI - Mijn Recepten</title>
</svelte:head>

<div class="page container">
  <a href="{base}/recepten" class="back-link">
    <Icon name="arrow-left" size={20} />
    Terug naar recepten
  </a>

  <header class="page-header">
    <h1><Icon name="sparkles" size={32} /> Zoek met AI</h1>
    <p class="subtitle">
      Echte recepten van {$settings.aiSources.join(", ")}. Gezocht via GreenPT.
    </p>
  </header>

  {#if !$settings.aiSearch}
    <section class="panel">
      <p>Recepten zoeken met AI staat uit.</p>
      <a href="{base}/instellingen" class="btn btn-primary">Aanzetten in Instellingen</a>
    </section>
  {:else}
    <form class="panel" onsubmit={search}>
      <div class="form-group">
        <label for="ai-ingredients">Ingrediënten die ik wil gebruiken</label>
        <input id="ai-ingredients" type="text" bind:value={$lastSearch.ingredients} placeholder="bijv. courgette, feta" maxlength="300" />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="ai-category">Soort gerecht</label>
          <select id="ai-category" bind:value={$lastSearch.category}>
            <option value="">Maakt niet uit</option>
            {#each CATEGORIES as cat}
              <option value={cat.value}>{cat.label}</option>
            {/each}
          </select>
        </div>
        <div class="form-group">
          <label for="ai-time">Max. kooktijd (min)</label>
          <input id="ai-time" type="number" min="1" max="1440" inputmode="numeric" bind:value={$lastSearch.maxCookTime} />
        </div>
        <div class="form-group">
          <label for="ai-servings">Personen</label>
          <input id="ai-servings" type="number" min="1" max="100" inputmode="numeric" bind:value={$lastSearch.servings} />
        </div>
      </div>
      <div class="form-group">
        <label for="ai-wishes">Wensen</label>
        <input id="ai-wishes" type="text" bind:value={$lastSearch.wishes} placeholder="bijv. vegetarisch, zonder noten" maxlength="300" />
      </div>
      <Button type="submit" disabled={isSearching} fullWidth>
        <Icon name="search" size={20} />
        {isSearching ? "Zoeken…" : "Zoeken"}
      </Button>
    </form>

    {#if errorMessage}
      <div class="error-message" role="alert">{errorMessage}</div>
    {/if}

    {#if isSearching}
      <p class="status" role="status">Recepten zoeken op {$settings.aiSources.length} sites… Dit kan even duren.</p>
    {/if}

    {#if $lastSearch.results}
      {@const results = $lastSearch.results}
      {#if results.length === 0}
        <p class="status" role="status">Niets gevonden. Probeer minder of andere voorwaarden.</p>
      {:else}
        <h2 class="results-heading">{results.length} gevonden</h2>
        <ul class="results" role="list">
          {#each results as result (result.url)}
            <li class="result" class:open={openUrl === result.url}>
              <div class="result-head">
                <div>
                  <h3>{result.title}</h3>
                  <p class="result-source">{result.source}</p>
                  {#if $lastSearch.imported[result.url]}
                    <p class="result-imported">
                      <Icon name="check" size={18} strokeWidth={3} />
                      Geïmporteerd ·
                      <a href="{base}/recepten/{$lastSearch.imported[result.url]}?van=zoeken">Bekijk recept</a>
                    </p>
                  {/if}
                  {#if result.snippet}<p class="result-snippet">{result.snippet}</p>{/if}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={loadingUrl !== null}
                  onclick={() => view(result)}
                >
                  {loadingUrl === result.url ? "Ophalen…" : openUrl === result.url ? "Sluiten" : "Bekijk"}
                </Button>
              </div>

              {#if openUrl === result.url && draft}
                <div class="preview">
                  {#if draftPhoto}
                    <img class="preview-photo" src={draftPhoto.imageUrl} alt="" referrerpolicy="no-referrer" />
                  {/if}
                  <h4>{draft.title}</h4>
                  <p class="preview-meta">
                    {getCategoryLabel(draft.category)}
                    {#if draft.cookTime} · {draft.cookTime} min{/if}
                    {#if draft.servings} · {draft.servings} personen{/if}
                  </p>
                  {#if draftMethod === "ai"}
                    <p class="preview-note">
                      Deze site had geen vaste receptgegevens; GreenPT heeft het recept uit de tekst gehaald.
                      Controleer het even met de bron.
                    </p>
                  {/if}
                  <h5>Ingrediënten</h5>
                  <ul>
                    {#each draft.ingredients as ingredient}<li>{ingredient}</li>{/each}
                  </ul>
                  {#if draft.instructions}
                    <h5>Bereiding</h5>
                    <ol>
                      {#each draft.instructions.split("\n") as step}<li>{step}</li>{/each}
                    </ol>
                  {/if}
                  <p class="preview-source">
                    <a href={draft.sourceUrl} target="_blank" rel="noopener noreferrer">
                      Bekijk op {result.source} <Icon name="external" size={16} />
                    </a>
                  </p>
                  {#if draftPhoto}
                    <label class="with-photo">
                      <input type="checkbox" bind:checked={withPhoto} />
                      Foto van {result.source} meenemen
                    </label>
                  {/if}
                  <Button onclick={importDraft} disabled={isImporting}>
                    <Icon name="plus" size={20} />
                    {isImporting ? "Importeren…" : "Importeren"}
                  </Button>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .preview-photo {
    width: 100%;
    max-height: 240px;
    object-fit: cover;
    border-radius: var(--border-radius-md);
    margin-bottom: var(--space-sm);
    background: var(--color-bg-subtle);
  }

  .with-photo {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    min-height: var(--touch-target-min);
    margin-bottom: var(--space-sm);
    cursor: pointer;
  }

  .with-photo input {
    width: 22px;
    height: 22px;
  }

  .page {
    padding: var(--space-lg) var(--content-padding);
    max-width: 760px;
  }

  .back-link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
    margin-bottom: var(--space-md);
    color: var(--color-text-secondary);
    text-decoration: none;
  }

  .page-header h1 {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    color: var(--color-text);
  }

  .page-header h1 :global(.icon) {
    color: var(--color-ai);
  }

  .subtitle {
    margin-top: var(--space-xs);
    color: var(--color-text-muted);
  }

  .panel {
    background: var(--color-bg-card);
    padding: var(--space-lg);
    border-radius: var(--border-radius-lg);
    margin: var(--space-lg) 0;
  }

  .form-group {
    margin-bottom: var(--space-md);
  }

  .form-row {
    display: grid;
    grid-template-columns: 2fr 1fr 1fr;
    gap: var(--space-md);
  }

  @media (max-width: 600px) {
    .form-row {
      grid-template-columns: 1fr 1fr;
    }
    .form-row .form-group:first-child {
      grid-column: 1 / -1;
    }
  }

  .error-message {
    background: var(--color-error-soft);
    color: var(--color-error);
    padding: var(--space-md);
    border-radius: var(--border-radius-md);
    margin-bottom: var(--space-lg);
  }

  .status {
    color: var(--color-text-muted);
    margin: var(--space-lg) 0;
  }

  .results-heading {
    font-size: var(--font-size-lg);
    margin-bottom: var(--space-md);
  }

  .results {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
  }

  .result {
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--border-radius-lg);
    padding: var(--space-md) var(--space-lg);
  }

  .result.open {
    border-color: var(--color-ai);
  }

  .result-head {
    display: flex;
    gap: var(--space-md);
    justify-content: space-between;
    align-items: flex-start;
  }

  .result-head h3 {
    font-size: var(--font-size-base);
    margin: 0;
  }

  .result-source {
    color: var(--color-ai);
    font-weight: 600;
    font-size: var(--font-size-sm);
    margin: 2px 0 0;
  }

  .result-imported {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin: var(--space-xs) 0 0;
    color: var(--color-primary);
    font-weight: 600;
  }

  .result-snippet {
    color: var(--color-text-muted);
    margin: var(--space-xs) 0 0;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .preview {
    margin-top: var(--space-md);
    padding-top: var(--space-md);
    border-top: 1px solid var(--color-border);
  }

  .preview h4 {
    font-size: var(--font-size-lg);
    margin: 0;
  }

  .preview h5 {
    font-size: var(--font-size-base);
    margin: var(--space-md) 0 var(--space-xs);
  }

  .preview ul,
  .preview ol {
    padding-left: 1.4em;
    margin: 0;
  }

  .preview li {
    margin-bottom: 4px;
  }

  .preview-meta {
    color: var(--color-text-muted);
    margin: 2px 0 0;
  }

  .preview-note {
    margin: var(--space-sm) 0 0;
    padding: var(--space-sm) var(--space-md);
    background: var(--color-ai-soft);
    border-left: 4px solid var(--color-ai);
    border-radius: var(--border-radius-sm);
  }

  .preview-source {
    margin: var(--space-md) 0;
  }

  .preview-source a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
</style>
