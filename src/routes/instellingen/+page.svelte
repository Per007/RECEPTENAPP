<script lang="ts">
  import { goto } from "$app/navigation";
  import { base } from "$app/paths";
  import {
    exportRecipes,
    importRecipes,
    deleteAllRecipes,
    ImportError,
    recipes,
  } from "$lib/stores/recipes";
  import { bookCode } from "$lib/stores/book";
  import { unlinkDevice } from "$lib/stores/link";
  import { formatCode } from "$lib/api/code";
  import QrCode from "$lib/components/QrCode.svelte";
  import { theme } from "$lib/stores/theme";
  import { settings } from "$lib/stores/settings";
  import Button from "$lib/components/Button.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Spinner from "$lib/components/Spinner.svelte";
  import { version } from "../../../package.json";
  import { aiStatus } from "$lib/api/client";
  import { normalizeDomain } from "$lib/api/domain";
  import { DEFAULT_AI_SOURCES, MAX_AI_SOURCES } from "$lib/api/types";

  // --- Recepten zoeken met AI ---
  let aiAvailable = $state<boolean | null>(null);
  let newSource = $state("");
  let sourceError = $state("");

  $effect(() => {
    if ($settings.aiSearch && aiAvailable === null) {
      aiStatus()
        .then((available) => (aiAvailable = available))
        .catch(() => {}); // Offline: geen melding, het zoekscherm meldt het zelf.
    }
  });

  function addSource(event: SubmitEvent) {
    event.preventDefault();
    const domain = normalizeDomain(newSource);
    if (!domain) {
      sourceError = "Dat is geen geldige site. Typ bijvoorbeeld okokorecepten.nl.";
      return;
    }
    if ($settings.aiSources.includes(domain)) {
      sourceError = `${domain} staat al in de lijst.`;
      return;
    }
    if ($settings.aiSources.length >= MAX_AI_SOURCES) return;
    settings.setAiSources([...$settings.aiSources, domain]);
    newSource = "";
    sourceError = "";
  }

  function removeSource(source: string) {
    settings.setAiSources($settings.aiSources.filter((s) => s !== source));
  }

  function resetSources() {
    settings.setAiSources(DEFAULT_AI_SOURCES);
    sourceError = "";
  }

  let fileInput: HTMLInputElement;
  let isExporting = $state(false);
  let isImporting = $state(false);
  let importMode = $state<"merge" | "replace">("merge");
  let statusMessage = $state("");
  let statusType = $state<"success" | "error" | "">("");

  const WIPE_WARNING =
    "Hiermee verwijder je alle recepten uit het receptenboek, op alle gekoppelde apparaten. Dit kan niet ongedaan worden gemaakt.";
  const NO_CONNECTION =
    "Dat is niet gelukt. Controleer de internetverbinding en probeer het opnieuw.";

  // De link in de QR-code opent de app op het andere apparaat en koppelt het meteen.
  const linkUrl = $derived(
    $bookCode ? `${location.origin}${base}/koppelen?code=${$bookCode}` : "",
  );

  async function handleUnlink() {
    if (
      confirm(
        "Weet je het zeker? De recepten blijven bewaard, maar dit apparaat heeft daarna de code weer nodig.",
      )
    ) {
      await unlinkDevice();
      goto(`${base}/welkom`, { replaceState: true });
    }
  }

  async function handleExport() {
    isExporting = true;
    statusMessage = "";

    try {
      await exportRecipes();
      statusMessage = `${$recipes.length} recept(en) geëxporteerd`;
      statusType = "success";
    } catch (error) {
      statusMessage = "Fout bij exporteren";
      statusType = "error";
      console.error(error);
    } finally {
      isExporting = false;
    }
  }

  function triggerImport() {
    fileInput?.click();
  }

  async function handleImport(e: Event) {
    const target = e.target as HTMLInputElement;
    const file = target.files?.[0];
    if (!file) return;

    if (importMode === "replace" && !confirm(WIPE_WARNING)) {
      target.value = "";
      return;
    }

    isImporting = true;
    statusMessage = "";

    try {
      const count = await importRecipes(file, importMode);
      statusMessage = `${count} recept(en) geïmporteerd`;
      statusType = "success";
    } catch (error) {
      statusMessage =
        error instanceof ImportError
          ? error.message
          : NO_CONNECTION;
      statusType = "error";
      console.error(error);
    } finally {
      isImporting = false;
      target.value = "";
    }
  }

  async function handleClearData() {
    if (!confirm(WIPE_WARNING)) return;

    try {
      await deleteAllRecipes();
      statusMessage = "Alle recepten verwijderd";
      statusType = "success";
    } catch (error) {
      statusMessage = NO_CONNECTION;
      statusType = "error";
      console.error(error);
    }
  }
</script>

<svelte:head>
  <title>Instellingen - Mijn Recepten</title>
</svelte:head>

<div class="page container">
  <header class="page-header">
    <h1 class="title-with-icon"><Icon name="sliders" size={30} /> Instellingen</h1>
  </header>

  {#if statusMessage}
    <div class="status-message {statusType}" role="status" aria-live="polite">
      <Icon name={statusType === "error" ? "alert" : "check"} size={22} />
      <span>{statusMessage}</span>
    </div>
  {/if}

  {#if $bookCode}
    <section class="section">
      <h2 class="title-with-icon"><Icon name="smartphone" size={24} /> Ander apparaat koppelen</h2>
      <p class="section-description">
        Typ deze code in op het andere apparaat, of scan de QR-code met de
        camera.
      </p>
      <p class="code-heading">Jouw receptenboek-code</p>
      <p class="book-code">{formatCode($bookCode)}</p>
      <QrCode text={linkUrl} />
      <p class="code-warning">
        Bewaar deze code goed. Wie de code heeft, kan de recepten zien en
        wijzigen.
      </p>
    </section>
  {/if}

  <section class="section">
    <h2 class="title-with-icon"><Icon name="palette" size={24} /> Uiterlijk & Functionaliteit</h2>
    <div class="theme-toggle-wrapper">
      <span class="theme-label" id="theme-label">Donkere modus</span>
      <label class="switch">
        <input
          type="checkbox"
          checked={$theme === "dark"}
          onchange={theme.toggle}
          aria-labelledby="theme-label"
        />
        <span class="slider"></span>
      </label>
    </div>

    <div class="theme-toggle-wrapper">
      <span class="theme-label" id="whatsapp-label"
        >Verberg WhatsApp deelknop</span
      >
      <label class="switch">
        <input
          type="checkbox"
          checked={$settings.hideWhatsappShare}
          onchange={settings.toggleWhatsappShare}
          aria-labelledby="whatsapp-label"
        />
        <span class="slider"></span>
      </label>
    </div>
  </section>

  <section class="section">
    <h2 class="title-with-icon ai-title"><Icon name="sparkles" size={24} /> Recepten zoeken met AI</h2>
    <p class="section-description">
      Zoek echte recepten op je favoriete receptsites aan de hand van een paar
      voorwaarden, en importeer ze met één klik. Geïmporteerde recepten krijgen
      een AI-label en een link naar de bron. Het zoeken gebeurt via GreenPT.
    </p>
    <div class="theme-toggle-wrapper">
      <span class="theme-label" id="ai-label">Recepten zoeken met AI</span>
      <label class="switch">
        <input
          type="checkbox"
          checked={$settings.aiSearch}
          onchange={settings.toggleAiSearch}
          aria-labelledby="ai-label"
        />
        <span class="slider"></span>
      </label>
    </div>

    {#if $settings.aiSearch}
      {#if aiAvailable === false}
        <p class="ai-warning" role="status">
          AI-zoeken is op de server nog niet ingesteld (de GreenPT-sleutel
          ontbreekt). Zie "Recepten zoeken met AI" in de README.
        </p>
      {/if}

      <h3 class="sources-heading">Bronnen</h3>
      <p class="section-description">
        Alleen op deze sites wordt gezocht (maximaal {MAX_AI_SOURCES}).
      </p>
      <ul class="source-list">
        {#each $settings.aiSources as source (source)}
          <li>
            <span>{source}</span>
            <button
              type="button"
              class="source-remove"
              aria-label="Verwijder {source}"
              onclick={() => removeSource(source)}
              disabled={$settings.aiSources.length <= 1}><Icon name="x" size={18} /></button
            >
          </li>
        {/each}
      </ul>
      <form class="source-add" onsubmit={addSource}>
        <input
          type="text"
          bind:value={newSource}
          placeholder="bijv. okokorecepten.nl"
          aria-label="Nieuwe bron"
          autocomplete="off"
          autocapitalize="off"
        />
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={$settings.aiSources.length >= MAX_AI_SOURCES}
          >Toevoegen</Button
        >
      </form>
      {#if sourceError}
        <p class="source-error" role="alert">{sourceError}</p>
      {/if}
      <button type="button" class="link-button" onclick={resetSources}
        >Standaardlijst terugzetten</button
      >
    {/if}
  </section>

  <section class="section">
    <h2 class="title-with-icon"><Icon name="download" size={24} /> Gegevens Exporteren</h2>
    <p class="section-description">
      Download al uw recepten als een bestand om te bewaren als reservekopie.
    </p>

    <div class="info-box">
      <span class="icon"><Icon name="info" size={22} /></span>
      <p>
        Uw recepten staan in uw receptenboek op internet en zijn op elk
        gekoppeld apparaat te zien. Een backup-bestand is een extra
        reservekopie.
      </p>
    </div>

    <Button
      onclick={handleExport}
      disabled={isExporting || $recipes.length === 0}
    >
      {#if isExporting}
        <Spinner /> Exporteren…
      {:else}
        <Icon name="download" size={22} /> Download backup ({$recipes.length} recepten)
      {/if}
    </Button>
  </section>

  <section class="section">
    <h2 class="title-with-icon"><Icon name="upload" size={24} /> Gegevens Importeren</h2>
    <p class="section-description">
      Laad recepten vanuit een eerder geëxporteerd bestand. Ze verschijnen op
      alle gekoppelde apparaten. Hiervoor is internet nodig.
    </p>

    <div class="import-options">
      <label class="radio-option">
        <input
          type="radio"
          name="importMode"
          value="merge"
          bind:group={importMode}
        />
        <span class="radio-label">
          <strong>Toevoegen</strong>
          <span class="radio-desc">Voeg nieuwe recepten toe aan bestaande</span>
        </span>
      </label>
      <label class="radio-option">
        <input
          type="radio"
          name="importMode"
          value="replace"
          bind:group={importMode}
        />
        <span class="radio-label">
          <strong>Vervangen</strong>
          <span class="radio-desc"
            >Verwijder alles, op alle gekoppelde apparaten, en vervang met
            geïmporteerde recepten</span
          >
        </span>
      </label>
    </div>

    <input
      bind:this={fileInput}
      type="file"
      accept=".json,application/json"
      class="file-input"
      onchange={handleImport}
      aria-label="Selecteer backup bestand"
    />

    <Button variant="secondary" onclick={triggerImport} disabled={isImporting}>
      {#if isImporting}<Spinner /> Importeren…{:else}<Icon name="folder" size={22} /> Selecteer bestand{/if}
    </Button>
  </section>

  <section class="section danger-zone">
    <h2 class="title-with-icon danger-title"><Icon name="alert" size={24} /> Gevarenzone</h2>
    <p class="section-description">
      Verwijder alle recepten uit het receptenboek, op alle gekoppelde
      apparaten. Dit kan niet ongedaan worden gemaakt!
    </p>
    <Button variant="danger" onclick={handleClearData}>
      <Icon name="trash" size={22} />
      Alle recepten verwijderen
    </Button>

    <p class="section-description unlink-description">
      Of ontkoppel alleen dit apparaat. De recepten blijven dan bewaard.
    </p>
    <Button variant="secondary" onclick={handleUnlink}>
      <Icon name="unlink" size={22} />
      Dit apparaat ontkoppelen
    </Button>
  </section>

  <section class="section">
    <h2 class="title-with-icon"><Icon name="info" size={24} /> Over deze app</h2>
    <div class="about-content">
      <p><strong>Mijn Recepten</strong> v{version}</p>
      <p>Een eenvoudige app voor het opslaan en beheren van recepten.</p>
      <ul class="feature-list">
        <li><Icon name="check" size={20} /> Recepten op al uw apparaten</li>
        <li><Icon name="check" size={20} /> Lezen werkt ook zonder internet</li>
        <li><Icon name="check" size={20} /> Foto's toevoegen</li>
        <li><Icon name="check" size={20} /> Zoeken op ingrediënten</li>
        <li><Icon name="check" size={20} /> Gegevens exporteren/importeren</li>
        <li><Icon name="check" size={20} /> Grote knoppen en tekst</li>
      </ul>
    </div>
  </section>
</div>

<style>
  .page {
    padding: var(--space-lg) var(--content-padding);
    max-width: 700px;
  }

  .page-header {
    margin-bottom: var(--space-lg);
  }

  .status-message {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    padding: var(--space-md);
    border-radius: var(--border-radius-md);
    margin-bottom: var(--space-lg);
    font-weight: var(--font-weight-medium);
  }

  .status-message.success {
    background: color-mix(in srgb, var(--color-success) 14%, transparent);
    color: var(--color-success);
  }

  .status-message.error {
    background: var(--color-error-soft);
    color: var(--color-error);
  }

  .section {
    background: var(--color-bg-card);
    padding: var(--space-lg);
    border-radius: var(--border-radius-lg);
    margin-bottom: var(--space-lg);
  }

  .section h2 {
    font-size: var(--font-size-lg);
    margin-bottom: var(--space-sm);
  }

  .section-description {
    color: var(--color-text-secondary);
    margin-bottom: var(--space-lg);
  }

  .import-options {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
    margin-bottom: var(--space-lg);
  }

  .radio-option {
    display: flex;
    align-items: flex-start;
    gap: var(--space-md);
    cursor: pointer;
    padding: var(--space-md);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--border-radius-md);
    transition: border-color var(--transition-fast);
  }

  .radio-option:has(input:checked) {
    border-color: var(--color-primary);
    background: rgba(46, 125, 50, 0.05);
  }

  .radio-option input {
    width: 24px;
    height: 24px;
    margin-top: 2px;
  }

  .radio-label {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .radio-desc {
    font-size: var(--font-size-sm);
    color: var(--color-text-secondary);
  }

  .file-input {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    border: 0;
  }

  .code-heading {
    font-weight: var(--font-weight-semibold);
    text-align: center;
    margin-bottom: var(--space-xs);
  }

  .book-code {
    /* Past op één regel, ook op een smalle telefoon. */
    font-size: clamp(1.125rem, 5.5vw, var(--font-size-xl));
    font-weight: var(--font-weight-bold);
    letter-spacing: 0.02em;
    text-align: center;
    white-space: nowrap;
    margin-bottom: var(--space-lg);
    user-select: all;
  }

  .code-warning {
    margin-top: var(--space-lg);
    color: var(--color-text-secondary);
    text-align: center;
  }

  .unlink-description {
    margin-top: var(--space-xl);
  }

  .danger-zone {
    border: 2px solid var(--color-error);
  }

  .danger-zone h2 {
    color: var(--color-error);
  }

  .about-content p {
    margin-bottom: var(--space-sm);
  }

  .feature-list {
    list-style: none;
    padding: 0;
    margin-top: var(--space-md);
  }

  .feature-list li {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    padding: var(--space-xs) 0;
    color: var(--color-text-secondary);
  }

  .theme-toggle-wrapper {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-sm) 0;
  }

  .theme-label {
    font-weight: var(--font-weight-medium);
  }

  /* Simple Toggle Switch */
  .switch {
    position: relative;
    display: inline-block;
    width: 60px;
    height: 34px;
  }

  .switch input {
    opacity: 0;
    width: 0;
    height: 0;
  }

  .slider {
    position: absolute;
    cursor: pointer;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background-color: #ccc;
    transition: 0.4s;
    border-radius: 34px;
  }

  .slider:before {
    position: absolute;
    content: "";
    height: 26px;
    width: 26px;
    left: 4px;
    bottom: 4px;
    background-color: white;
    transition: 0.4s;
    border-radius: 50%;
  }

  input:checked + .slider {
    background-color: var(--color-primary);
  }

  input:focus + .slider {
    box-shadow: 0 0 1px var(--color-primary);
  }

  input:checked + .slider:before {
    transform: translateX(26px);
  }

  .ai-warning {
    margin: var(--space-md) 0;
    padding: var(--space-sm) var(--space-md);
    background: var(--color-ai-soft);
    border-left: 4px solid var(--color-ai);
    border-radius: var(--border-radius-sm);
  }

  .sources-heading {
    margin: var(--space-lg) 0 var(--space-xs);
    font-size: var(--font-size-base);
  }

  .source-list {
    list-style: none;
    padding: 0;
    margin: 0 0 var(--space-sm);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-xs);
  }

  .source-list li {
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
    padding: 4px 4px 4px var(--space-sm);
    border: 1px solid var(--color-border);
    border-radius: 999px;
    background: var(--color-bg-subtle);
  }

  .source-remove {
    border: none;
    background: none;
    color: var(--color-text-muted);
    width: 32px;
    height: 32px;
    border-radius: 50%;
    cursor: pointer;
  }

  .source-remove:hover:not(:disabled) {
    background: var(--color-bg-hover);
    color: var(--color-error);
  }

  .source-remove:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .source-add {
    display: flex;
    gap: var(--space-xs);
    align-items: center;
  }

  .source-add input {
    flex: 1;
    min-width: 0;
    padding: var(--space-xs) var(--space-sm);
    border: 1px solid var(--color-border-strong);
    border-radius: var(--border-radius-sm);
    background: var(--color-bg-card);
    color: var(--color-text);
    font-size: var(--font-size-base);
  }

  .source-error {
    color: var(--color-error);
    margin: var(--space-xs) 0 0;
  }

  .link-button {
    margin-top: var(--space-sm);
    background: none;
    border: none;
    padding: 0;
    color: var(--color-primary);
    text-decoration: underline;
    cursor: pointer;
    font-size: var(--font-size-sm);
  }

  @media (max-width: 700px) {
    .section :global(.btn) {
      width: 100% !important;
      white-space: normal !important;
      height: auto !important;
      min-height: var(--touch-target-comfortable);
    }
  }

  .info-box {
    background: rgba(33, 150, 243, 0.1);
    border: 1px solid rgba(33, 150, 243, 0.3);
    border-radius: var(--border-radius-md);
    padding: var(--space-md);
    margin-bottom: var(--space-lg);
    display: flex;
    gap: var(--space-sm);
    font-size: var(--font-size-sm);
    color: var(--color-text-primary);
  }

  .info-box .icon {
    display: inline-flex;
    flex-shrink: 0;
    color: var(--color-primary);
  }

  .feature-list li :global(svg) {
    color: var(--color-success);
  }

  .section h2.ai-title :global(svg) {
    color: var(--color-ai);
  }

  .section h2.danger-title :global(svg) {
    color: var(--color-error);
  }

  .info-box p {
    margin: 0;
    line-height: 1.5;
  }
</style>
