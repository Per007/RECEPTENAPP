# AI-recepten zoeken via GreenPT — ontwerp

Datum: 2026-11-22

## Doel en waarom

Recepten vinden die passen bij een paar voorwaarden (ingrediënten die je hebt, soort gerecht,
kooktijd, aantal personen, wensen) en ze met één klik in het receptenboek zetten. Het moeten
**echte, bestaande recepten** zijn van een **vooraf bepaald lijstje sites**, niet door AI bedacht.
De functie is aan/uit te zetten, en recepten die zo binnenkomen blijven herkenbaar.

## Doelen

- Zoekscherm met voorwaarden → een handvol voorstellen (titel, site, korte tekst).
- Voorstel bekijken (ingrediënten, bereiding, tijd, personen) → "Importeren" bewaart het als gewoon recept.
- Alleen resultaten van de sites op de bronnenlijst.
- Ingrediënten en bereiding zo letterlijk mogelijk van de bron overnemen.
- Geïmporteerde recepten krijgen een herkenbaar AI-label en houden hun bronlink, ook na bewerken,
  synchroniseren, exporteren en importeren.
- Aan/uit-schakelaar in Instellingen; standaard uit.

## Niet-doelen (voor nu)

- Foto's van de bronsite overnemen (auteursrecht en extra opslag). De gebruiker kan zelf een foto toevoegen.
- Door AI bedachte of aangepaste recepten.
- Een filter "alleen AI-recepten" in het overzicht.
- Bronnenlijst en schakelaar delen tussen apparaten (ze staan per apparaat, net als de WhatsApp-instelling).

## Anti-doelen

- De GreenPT-sleutel mag nooit in de app of in git terechtkomen.
- De server mag geen willekeurige adressen ophalen (alleen pagina's van sites op de bronnenlijst).
- Geen recepten met verzonnen ingrediënten zonder dat zichtbaar is dat ze automatisch zijn binnengehaald.

## Aanpak (gekozen: optie 2)

1. *GreenPT zoekt, model leest uit:* eenvoudig, maar het model kan ingrediënten missen of verkeerd overnemen.
2. **GreenPT zoekt, server leest het recept zelf (gekozen).** De server haalt de gevonden pagina op en
   leest de receptgegevens die receptsites voor zoekmachines in de pagina zetten (schema.org `Recipe` in
   JSON-LD). Lukt dat niet, dan zet het GreenPT-taalmodel de paginatekst om (terugvaloptie).
   Gekozen omdat het de echte ingrediënten oplevert.
3. *Alles in de app met eigen sleutel:* afgevallen, de sleutel zou zichtbaar zijn.

## Ontwerp

### Sleutel en beschikbaarheid (server)

- `Env.GREENPT_API_KEY?: string` — Cloudflare-secret (`npx wrangler secret put GREENPT_API_KEY`);
  lokaal in `.dev.vars` (wordt toegevoegd aan `.gitignore`). README krijgt een paragraaf hierover.
- `Env.AI_LIMITER?: RateLimit` — eigen begrenzing (10 per 60 s per receptenboek) om GreenPT-kosten te beperken.
- Zonder sleutel geven de AI-endpoints `503 ai_unavailable`.

### Endpoints (Worker, achter de bestaande code-controle)

- `GET /api/ai/status` → `{ available: boolean }`.
- `POST /api/ai/search` — body `{ criteria, sources: string[] }`, waarbij
  `criteria = { ingredients?: string, category?: RecipeCategory, maxCookTime?: number, servings?: number, wishes?: string }`.
  Bouwt een zoekvraag (Nederlands, eindigt op "recept") en roept per bron parallel
  `POST https://api.greenpt.ai/v1/tools/websearch` aan met `"<termen> recept site:<domein>"`, `count: 3`,
  `language: "nl"`. Houdt alleen resultaten waarvan de host (of een subdomein) op de bronnenlijst staat,
  verwijdert dubbele URL's en geeft maximaal 10 terug: `{ results: [{ title, url, snippet, source }] }`.
  Max. 10 bronnen, domeinen worden genormaliseerd (zonder `https://`, `www.`, pad).
- `POST /api/ai/recipe` — body `{ url, sources }`. Weigert (`400 source_not_allowed`) als de host niet op
  de lijst staat of het geen `https:`-adres is. Haalt de pagina op (time-out ~8 s, max ~2 MB) en:
  1. zoekt `<script type="application/ld+json">`-blokken en daarin een `Recipe` (ook in `@graph`, in
     arrays, en `@type` als array);
  2. zet om: `name`→titel; `recipeIngredient`→ingrediënten; `recipeInstructions` (tekst, `HowToStep`,
     `HowToSection` met `itemListElement`)→één stap per regel; `recipeYield`→eerste getal als personen;
     `totalTime` (of `cookTime`+`prepTime`) ISO-8601→minuten; `recipeCategory`/trefwoorden→onze
     categorie via een woordenlijst, anders de gekozen zoekcategorie, anders `hoofdgerecht`;
     HTML-entiteiten en tags uit tekst halen;
  3. geen JSON-LD-recept of ophalen mislukt → terugvaloptie: paginatekst (of de `relevant_content`
     van het zoekresultaat) naar `POST https://api.greenpt.ai/v1/chat/completions`, model `glm-5.3`,
     met de opdracht alleen letterlijk over te nemen en JSON terug te geven; JSON tolerant uitlezen
     (eerste `{…}`-blok) en controleren. Lukt ook dat niet → `422 no_recipe_found`.
  Antwoord: `{ recipe: RecipeDraft, method: 'structured' | 'ai' }`, waarbij `RecipeDraft` de velden
  `title, category, ingredients, instructions, servings?, cookTime?, sourceUrl` heeft.
- GreenPT-fouten → `502 ai_failed`; begrenzing → `429 rate_limited`.

De GreenPT-aanroepen en het ophalen van pagina's gaan via een meegegeven `fetch`, zodat de tests ze nabootsen.

### Herkenbaarheid

- Nieuw optioneel veld `origin?: 'ai'` op `Recipe`, `RemoteRecipe` (en dus `RecipeInput`).
- Worker `parseFields` accepteert en bewaart `origin` (alleen de waarde `'ai'`); `toInput` in de app geeft het door,
  zodat bewerken het label niet wist. Export/import en IndexedDB nemen het mee (het zit al in het recept-object).
- `RecipeCard`: klein label "AI" (met icoon) naast de categorie.
- Receptpagina: regel "Automatisch geïmporteerd via GreenPT van <site>" met link naar de bron.

### Aan/uit en bronnen (app)

- `Settings` krijgt `aiSearch: boolean` (standaard `false`) en `aiSources: string[]`
  (standaard `ah.nl`, `leukerecepten.nl`, `24kitchen.nl`, `jumbo.com`, `smulweb.nl`), met functies om
  aan/uit te zetten en de lijst te bewaren.
- Instellingen: sectie "Recepten zoeken met AI (GreenPT)" met schakelaar; als die aan staat, de bronnenlijst
  (toevoegen/verwijderen, terugzetten naar standaard) en een melding als de server geen sleutel heeft
  (`/api/ai/status`).
- Staat de schakelaar aan: knop "Zoek met AI" op het receptenoverzicht → nieuwe pagina `/recepten/zoeken`.
  Staat hij uit, dan is de knop er niet en verwijst de pagina naar Instellingen.

### Zoekpagina `/recepten/zoeken`

```
[ Ingrediënten die ik heb: courgette, feta      ]
[ Soort: Hoofdgerecht v ] [ Max. 30 min ] [ 4 pers. ]
[ Wensen: vegetarisch                           ]
                                   [ Zoeken ]
— Courgettepasta met feta        allerhande · ah.nl   [Bekijk]
— Gevulde courgette              leukerecepten.nl     [Bekijk]
```

"Bekijk" haalt het recept op en toont titel, ingrediënten, stappen, tijd en personen, met "Importeren".
Importeren roept de bestaande `addRecipe` aan met `origin: 'ai'`, `sourceUrl`, `isFavorite: false`, `photos: []`
en gaat naar de receptpagina. Meldingen zijn in gewone taal (geen verbinding, niets gevonden, niet beschikbaar, te vaak).

## Tests

- Worker: omzetten van JSON-LD (gewoon, `@graph`, arrays, `HowToSection`), ISO-duur→minuten, opbrengst→personen,
  categorie-woordenlijst; endpoints met nagebootste fetch (filteren op bronnen, weigeren van vreemde host,
  terugvaloptie, geen sleutel → 503); `parseFields` bewaart `origin`.
- App: `toInput`/`toLocal` behouden `origin`; instellingen met standaardbronnen.

## Aan de bouwer overgelaten

- Precieze woordenlijst voor categorieën en de tekst van de prompt voor de terugvaloptie.
- Of de zoekfunctie `site:` ondersteunt: zo niet, zonder `site:` zoeken met de sitenaam in de zoekvraag;
  het filteren op host blijft gelden.
- Opmaak van het label en de zoekpagina binnen de bestaande stijl (`variables.css`, `Icon.svelte`).
