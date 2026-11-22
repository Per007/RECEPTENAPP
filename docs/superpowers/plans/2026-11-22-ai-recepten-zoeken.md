# AI-recepten zoeken Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Echte recepten van een bronnenlijst zoeken via GreenPT en als herkenbaar AI-recept importeren, aan/uit te zetten in Instellingen.

**Architecture:** De Worker krijgt `/api/ai/*`-endpoints die de GreenPT-zoekfunctie aanroepen, gevonden pagina's ophalen en het schema.org-recept (JSON-LD) uitlezen, met het GreenPT-taalmodel als terugvaloptie. De app krijgt instellingen, een zoekpagina en een `origin: 'ai'`-label.

**Tech Stack:** SvelteKit 5 (app), Cloudflare Worker + D1, Vitest (`npm test`, `npm run test:worker`).

**Spec:** `docs/superpowers/specs/2026-11-22-ai-recepten-zoeken-design.md`

## Global Constraints

- GreenPT basis-URL `https://api.greenpt.ai/v1`; zoeken `POST /tools/websearch` `{query,count,language}`; chat `POST /chat/completions`, model `glm-5.3`; header `Authorization: Bearer <GREENPT_API_KEY>`.
- Sleutel alleen als `Env.GREENPT_API_KEY` (secret / `.dev.vars`), nooit in de app.
- Foutcodes: `503 ai_unavailable`, `400 source_not_allowed`, `400 invalid_request`, `422 no_recipe_found`, `502 ai_failed`, `429 rate_limited`.
- Max 10 bronnen, max 10 zoekresultaten, `count: 3` per bron; pagina ophalen max 8 s en 2 MB; alleen `https:`.
- Standaardbronnen: `ah.nl`, `leukerecepten.nl`, `24kitchen.nl`, `jumbo.com`, `smulweb.nl`.
- Label: `origin?: 'ai'`; teksten in het Nederlands.

## Review Focus

- Bron ingevoerd als `https://www.ah.nl/allerhande` → genormaliseerd naar `ah.nl`, subdomein `www.ah.nl` toegestaan (Task 1).
- Lookalike host `evilah.nl` of `ah.nl.evil.com` mag niet als `ah.nl` doorgaan (Task 1).
- JSON-LD met HTML-entiteiten/tags in stappen en ingrediënten → schone tekst (Task 2).
- Recept bewerken na import wist `origin` niet (Task 4).
- GreenPT-antwoord met tekst rond de JSON of ongeldige JSON → nette 422, geen 500 (Task 3).

---

### Task 1: Gedeelde types en bronnen-hulpfuncties

**Files:** Modify `src/lib/api/types.ts`; Create `worker/ai/sources.ts`, `worker/ai/sources.test.ts`

**Produces:**
- `types.ts`: `DEFAULT_AI_SOURCES: string[]`, `MAX_AI_SOURCES = 10`, `interface AiCriteria { ingredients?: string; category?: RecipeCategory; maxCookTime?: number; servings?: number; wishes?: string }`, `interface AiSearchResult { title: string; url: string; snippet: string; source: string }`, `interface RecipeDraft { title; category; ingredients: string[]; instructions: string; servings?; cookTime?; sourceUrl: string }`, `RemoteRecipe.origin?: 'ai'`.
- `sources.ts`: `normalizeDomain(input: string): string | null`, `hostAllowed(url: string, sources: string[]): string | null` (geeft de passende bron of null), `parseSources(value: unknown): string[] | null`.

- [ ] Test: `normalizeDomain('https://www.AH.nl/allerhande')==='ah.nl'`, `normalizeDomain('niet een domein')===null`; `hostAllowed('https://www.ah.nl/x',['ah.nl'])==='ah.nl'`, `hostAllowed('https://evilah.nl/',['ah.nl'])===null`, `hostAllowed('https://ah.nl.evil.com/',['ah.nl'])===null`, `hostAllowed('http://ah.nl/',['ah.nl'])===null`; `parseSources` weigert >10 of niet-array.
- [ ] Run `npm run test:worker -- sources` → FAIL; implement; → PASS. Commit.

### Task 2: JSON-LD-recept uitlezen

**Files:** Create `worker/ai/jsonld.ts`, `worker/ai/jsonld.test.ts`

**Produces:** `extractRecipe(html: string, url: string, fallbackCategory?: RecipeCategory): RecipeDraft | null`, `parseIsoDuration(v: unknown): number | undefined`, `parseYield(v: unknown): number | undefined`, `mapCategory(words: string[], fallback?: RecipeCategory): RecipeCategory`, `cleanText(s: string): string`, `pageText(html: string, max = 20000): string`.

- [ ] Tests: `parseIsoDuration('PT1H30M')===90`, `('PT45M')===45`, `('bla')===undefined`; `parseYield('4 personen')===4`, `(['6','6 stuks'])===6`; `mapCategory(['Dessert'])==='dessert'`, `(['soepen'])==='soep'`, `([],'salade')==='salade'`, `([])==='hoofdgerecht'`; `extractRecipe` met (a) los `Recipe`-object, (b) `@graph` met `@type: ['Recipe']`, (c) `HowToSection`→stappen per regel, (d) `&amp;`/`<b>` opgeschoond, (e) geen recept → null; totalTime ontbreekt → prepTime+cookTime.
- [ ] Run → FAIL; implement (regex op `<script[^>]*application/ld\+json[^>]*>`, per blok `JSON.parse` in try); → PASS. Commit.

### Task 3: GreenPT-client en AI-endpoints

**Files:** Create `worker/ai/greenpt.ts`, `worker/ai/handlers.ts`, `worker/ai/handlers.test.ts`; Modify `worker/index.ts` (Env + routes + AI_LIMITER), `wrangler.jsonc` (ratelimit `AI_LIMITER` 10/60 s, namespace_id `1003`), `.gitignore` (`.dev.vars`), `README.md`.

**Produces:**
- `greenpt.ts`: `webSearch(key, query, fetchFn): Promise<{title,link,snippet,relevant_content?}[]>`, `chatExtract(key, text, url, fallbackCategory, fetchFn): Promise<RecipeDraft | null>`; gooit `GreenptError` bij niet-OK.
- `handlers.ts`: `aiStatus(env)`, `aiSearch(request, env, fetchFn = fetch)`, `aiRecipe(request, env, fetchFn = fetch)`; routes `GET /api/ai/status`, `POST /api/ai/search`, `POST /api/ai/recipe` na `authenticate`; AI_LIMITER gekeyd op bookId.
- Zoekvraag: termen uit criteria (ingrediënten, categorie-label, "max N minuten", "N personen", wensen) + `recept site:<bron>`.

- [ ] Tests (handlers direct aanroepen met eigen env-object en nagebootste fetch): geen sleutel → 503; search filtert resultaten van niet-bronnen en dubbelen, max 10, één zoekaanroep per bron met `site:`; recipe met vreemde host → 400 zonder fetch; pagina met JSON-LD → `method:'structured'`, geen chat-aanroep; pagina zonder JSON-LD → chat-aanroep, `method:'ai'`; chat-antwoord met tekst rond JSON wordt gelezen; ongeldige JSON → 422; GreenPT 500 bij zoeken → 502. Plus via `api()`: `/api/ai/status` zonder code → 401.
- [ ] Run → FAIL; implement; → PASS; `npm run check:worker` schoon. Commit.

### Task 4: `origin` bewaren (server + app)

**Files:** Modify `worker/recipes.ts` (`parseFields`), `worker/recipes.test.ts`, `src/lib/db/types.ts` (`Recipe.origin?: 'ai'`), `src/lib/stores/recipes.ts` (`toInput`), `src/lib/stores/recipes.test.ts`.

- [ ] Tests: PUT met `origin:'ai'` → terug en in lijst; `origin:'x'` → 400; zonder origin → veld afwezig. App: `updateRecipe` op een AI-recept stuurt `origin:'ai'` mee.
- [ ] Run → FAIL; implement; → PASS. Commit.

### Task 5: App — client, instellingen, label, zoekpagina

**Files:** Modify `src/lib/api/client.ts` (`aiStatus(): Promise<boolean>`, `aiSearch(criteria, sources): Promise<AiSearchResult[]>`, `aiRecipe(url, sources): Promise<{recipe: RecipeDraft; method}>`), `src/lib/stores/settings.ts` (`aiSearch`, `aiSources`, `toggleAiSearch()`, `setAiSources(list)`), `src/routes/instellingen/+page.svelte`, `src/lib/components/RecipeCard.svelte`, `src/routes/recepten/[id]/+page.svelte`, `src/routes/recepten/+page.svelte`; Create `src/routes/recepten/zoeken/+page.svelte`, `src/lib/stores/settings.test.ts`.

- [ ] Test settings: standaard `aiSearch:false`, `aiSources` = DEFAULT_AI_SOURCES; oude opgeslagen instellingen zonder AI-velden krijgen de standaard.
- [ ] Implement UI volgens spec (schakelaar, bronnenlijst met toevoegen/verwijderen/standaard, statusmelding; knop "Zoek met AI" alleen als aan; zoekpagina met formulier → resultaten → Bekijk → Importeren via `addRecipe({...draft, origin:'ai', isFavorite:false, photos:[]})` → `goto('/recepten/<id>')`; label "AI" op kaart; regel met bronlink op receptpagina).
- [ ] `npm test`, `npm run check` schoon; app handmatig bekijken. Commit.
