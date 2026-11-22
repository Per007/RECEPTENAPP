<script lang="ts">
  import Icon from '$lib/components/Icon.svelte';
  import Spinner from '$lib/components/Spinner.svelte';
  import { base } from '$app/paths';
  import { 
    recipes, 
    isLoading, 
    favoritesCount,
    tryToggleFavorite 
  } from '$lib/stores/recipes';
  import RecipeCard from '$lib/components/RecipeCard.svelte';
  import Button from '$lib/components/Button.svelte';

  let favoriteRecipes = $derived($recipes.filter(r => r.isFavorite));
</script>

<svelte:head>
  <title>Favorieten - Mijn Recepten</title>
  <meta name="description" content="Uw favoriete recepten op één plek">
</svelte:head>

<div class="page container">
  <header class="page-header">
    <h1 class="title-with-icon"><Icon name="star" size={30} /> Favorieten</h1>
    <p class="subtitle">{$favoritesCount} favoriet{$favoritesCount !== 1 ? 'en' : ''}</p>
  </header>

  {#if $isLoading}
    <div class="loading" role="status">
      <p class="title-with-icon"><Spinner /> Favorieten laden…</p>
    </div>
  {:else if favoriteRecipes.length > 0}
    <div class="recipe-grid">
      {#each favoriteRecipes as recipe (recipe.id)}
        <RecipeCard 
          {recipe} 
          onFavoriteClick={(id) => tryToggleFavorite(id)} 
        />
      {/each}
    </div>
  {:else}
    <div class="empty-state">
      <div class="empty-icon" aria-hidden="true"><Icon name="star" size={40} /></div>
      <h2>Nog geen favorieten</h2>
      <p>Klik op het sterretje bij een recept om het als favoriet te markeren.</p>
      <Button onclick={() => window.location.href = `${base}/recepten`}>
        <Icon name="book" size={22} />
        Bekijk alle recepten
      </Button>
    </div>
  {/if}
</div>

<style>
  .page {
    padding: var(--space-lg) var(--content-padding);
  }

  .page-header {
    margin-bottom: var(--space-lg);
  }

  .page-header h1 {
    margin-bottom: var(--space-xs);
  }

  .subtitle {
    color: var(--color-text-secondary);
    margin: 0;
  }

  .recipe-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: var(--space-lg);
  }

  .loading {
    text-align: center;
    padding: var(--space-2xl);
    font-size: var(--font-size-lg);
    color: var(--color-text-secondary);
  }

  .empty-state {
    text-align: center;
    padding: var(--space-2xl) var(--space-lg);
    background: var(--color-bg-card);
    border-radius: var(--border-radius-lg);
  }

  .empty-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 88px;
    height: 88px;
    margin-bottom: var(--space-lg);
    border-radius: var(--border-radius-full);
    background: var(--color-primary-soft);
    color: var(--color-primary);
  }

  .empty-state h2 {
    margin-bottom: var(--space-sm);
  }

  .empty-state p {
    color: var(--color-text-secondary);
    margin-bottom: var(--space-lg);
  }
</style>
