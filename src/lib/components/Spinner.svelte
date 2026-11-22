<script lang="ts">
  // Draaiend rondje voor "bezig…"; staat stil als het systeem minder beweging vraagt.
  import Icon from "./Icon.svelte";

  let { size = 20 }: { size?: number } = $props();
</script>

<span class="spinner" aria-hidden="true"><Icon name="loader" {size} /></span>

<style>
  .spinner {
    display: inline-flex;
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation: none;
    }
  }
</style>
